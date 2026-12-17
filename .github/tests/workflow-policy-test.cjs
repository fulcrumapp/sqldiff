"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const yaml = require("js-yaml");

const root = path.resolve(__dirname, "..");
const ci = yaml.load(readFileSync(path.join(root, "workflows/ci.yml"), "utf8"));
const publish = yaml.load(readFileSync(path.join(root, "workflows/publish-npm.yml"), "utf8"));

test("public CI validates before main-only tagging", () => {
  assert.deepEqual(ci.on.pull_request.branches, ["main"]);
  assert.deepEqual(ci.on.merge_group.types, ["checks_requested"]);
  assert.deepEqual(ci.on.push.branches, ["main"]);
  assert.equal(ci.jobs["build-and-test"].needs, "ci");
  assert.equal(ci.jobs.tag.needs, "build-and-test");
  assert.equal(ci.jobs.tag.if, "github.event_name == 'push' && github.ref == 'refs/heads/main'");
  const steps = ci.jobs.ci.steps.map((step) => step.run).filter(Boolean);
  for (const command of ["yarn lint", "yarn build", "yarn test", "node --test .github/tests/*.cjs"]) {
    assert.ok(steps.includes(command), command);
  }
  for (const workflow of [ci, publish]) {
    for (const job of Object.values(workflow.jobs)) {
      assert.equal(job["runs-on"], "ubuntu-latest");
      for (const step of job.steps || []) {
        assert.doesNotMatch(step.uses || "", /fulcrumapp\/gh-workflows/);
      }
    }
  }
});

test("release version guard rejects manual version changes and invalid bases", () => {
  const script = ci.jobs.ci.steps.find((step) => step.name === "Protect release-managed version").run;
  const dir = mkdtempSync(path.join(os.tmpdir(), "sqldiff-version-policy-"));
  try {
    const git = path.join(dir, "git");
    writeFileSync(git, `#!/bin/sh
case "$1" in
  merge-base) echo "$BASE_SHA" ;;
  show) case "$2" in HEAD:*) cat "$FIXTURES/head" ;; *) cat "$FIXTURES/base" ;; esac ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
    writeFileSync(path.join(dir, "base"), '{"version":"1.0.0"}');
    for (const [head, base, expected] of [
      ['{"version":"1.0.0"}', "a".repeat(40), 0],
      ['{"version":"1.0.1"}', "a".repeat(40), 1],
      ["{}", "a".repeat(40), 1],
      ['{"version":"1.0.0"}', "0".repeat(40), 1]
    ]) {
      writeFileSync(path.join(dir, "head"), head);
      const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", script], {
        encoding: "utf8",
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, FIXTURES: dir, BASE_SHA: base, EVENT_NAME: "pull_request" }
      });
      assert.equal(result.status, expected, result.stderr);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("only stable version tags reach publishing and release", () => {
  const classifier = publish.jobs["classify-tag"];
  assert.equal(classifier.if, "github.ref_type == 'tag'");
  assert.equal(publish.jobs.publish.needs, "classify-tag");
  assert.equal(publish.jobs.publish.if, "needs.classify-tag.outputs.is_stable == 'true'");
  assert.equal(publish.jobs.release.needs, "publish");
  const dir = mkdtempSync(path.join(os.tmpdir(), "sqldiff-tag-policy-"));
  try {
    const output = path.join(dir, "output");
    for (const [ref, stable] of [
      ["refs/tags/v1.2.3", true], ["refs/tags/v01.2.3", false],
      ["refs/tags/v1.2.3-rc.1", false], ["refs/heads/main", false]
    ]) {
      writeFileSync(output, "");
      const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", classifier.steps[0].run], {
        env: { ...process.env, GITHUB_REF: ref, GITHUB_OUTPUT: output }
      });
      assert.equal(result.status, 0);
      assert.equal(readFileSync(output, "utf8"), `is_stable=${stable}\n`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
