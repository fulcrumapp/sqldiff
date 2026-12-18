# sqldiff

Diff SQL table definitions to produce statements to patch them. This module does not execute any SQL.

## Installation

The GitHub Packages name is `@fulcrumapp/sqldiff` (previously `sqldiff`).
Once the package is published, configure authentication for GitHub Packages and
install it with:

```sh
npm config set @fulcrumapp:registry https://npm.pkg.github.com
npm install @fulcrumapp/sqldiff
```

## Example

```js
import { Table, SchemaDiffer, Postgres, SQLite } from '@fulcrumapp/sqldiff';

// boilerplate to build up old/new table definitions
const oldTable = new Table('users');
const newTable = new Table('users');

oldTable.addColumn('id', 'pk');
oldTable.addColumn('name', 'string');

newTable.addColumn('id', 'pk');
newTable.addColumn('name', 'string');
newTable.addColumn('description', 'string');
newTable.addColumn('age', 'integer');
newTable.addColumn('height', 'double');

// generate a diff of the tables
const differ = new SchemaDiffer({ tables: [oldTable] },
                                { tables: [newTable] });

// now we can turn it into different SQL dialects
const pg = new Postgres(differ);
console.log(pg.generate());

// ALTER TABLE "users" ADD COLUMN "description" text;
// ALTER TABLE "users" ADD COLUMN "age" bigint;
// ALTER TABLE "users" ADD COLUMN "height" float;


const sqlite = new SQLite(differ);
console.log(sqlite.generate());

// ALTER TABLE `users` ADD COLUMN `description` TEXT;
// ALTER TABLE `users` ADD COLUMN `age` INTEGER;
// ALTER TABLE `users` ADD COLUMN `height` REAL;
```

## CI and releases

Non-draft pull requests, merge queue entries and pushes to `main` run local CI
on GitHub-hosted runners, including tests, lint, build and the release-managed
version check. `build-and-test` reports the combined result.

After successful validation on `main`, the local tagging job creates a release
version commit and tag. It requires the public-repository GitHub App secrets
`FULCRUM_CI_APP_ID_PUBLIC` and `FULCRUM_CI_APP_PRIVATE_KEY_PUBLIC`, with
contents write access. The publishing workflow publishes stable tagged releases
to GitHub Packages only; no npmjs.org publishing is configured. An unpublished
older version is not published after a newer stable tag exists; reruns can still
verify an already-published version.

The release actions and their tests were copied from the public
[`fulcrumapp/mixmatch`](https://github.com/fulcrumapp/mixmatch) repository.
The existing unprefixed `0.3.0` tag is ignored by the version calculator,
which may classify the full history on the first release.
