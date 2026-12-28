---
name: flyway-migration
description: How to write a Flyway migration that is safe on a filled database during a rolling deployment. Use when adding or reviewing a migration, or when a change to a JPA entity needs a schema change.
---

# Flyway migration

The tests migrate an empty database, so they never see the two ways a migration breaks production: the old app version still
runs against the new schema, and the tables hold rows. Naming, location and versioning rules are in the Database section of
[`CODING_STANDARDS.md`](../../../CODING_STANDARDS.md).

## Steps

1. **Find the version.** Run `git fetch`, then take the next number after the highest one on `origin/main` and on your branch.
   A migration that is on `origin/main` counts as released: correct it with a new migration. One that exists only on your branch
   may still be edited; a local database that already ran it then has to be recreated, which is the user's call.
2. **Classify every statement** with the tables below. Done when each one is either safe as it is or split.
3. **Write the migration**, with a comment on top that says why the tables look this way, as in the existing files.
4. **Update what belongs to it:**
   - the JPA entity, because Hibernate validates the mapping at startup;
   - for a new or removed table: the list in `DatabaseSchemaTests`; for a new schema: also its `CHECKED_SCHEMAS`;
   - `db/demo-data/R__demo_data.sql`, when a seeded table changes. It inserts with `ON CONFLICT DO NOTHING`, so rows that already
     exist keep their old values;
   - copies of the data in other modules, their events and `api/`, when the field travels further.
5. **Run `./mvnw verify`** in `backend/`. In your report, name every follow-up migration that has to wait for a later release.

## Compatible with the running version: expand, then contract

| Change | This release (expand) | A later release (contract) |
|---|---|---|
| Rename or change the type of a column | Add the new column, backfill it, write both | Read only the new one, then drop the old one |
| Drop a column or table | Stop using it in the code; make a `NOT NULL` column nullable or give it a default | Drop it |
| Add a required column | Add it with a default, or nullable with a backfill | Add `NOT NULL`, once no old version writes nulls |

If the project deploys with downtime, or has no released database yet, a single step is fine. Ask when you don't know.

## Safe on a filled table

| Statement | Do this on a large or busy table |
|---|---|
| `ADD COLUMN ... NOT NULL` without a default | Fails as soon as there are rows. Use a constant default (no table rewrite), or add, backfill and constrain |
| Volatile default such as `gen_random_uuid()` | Rewrites the table under an exclusive lock. Add the column first, then backfill |
| `CHECK`, foreign key, `NOT NULL` | Add the constraint `NOT VALID`, and run `VALIDATE CONSTRAINT` in the **next** migration file. In one file they share a transaction, which keeps the strong lock during the scan |
| `UNIQUE` | Check for duplicates first. Build the index concurrently, then `ADD CONSTRAINT ... UNIQUE USING INDEX` |
| `CREATE INDEX` | Blocks writes while it builds. Use `CONCURRENTLY`, see below |
| Backfill | Keep it in its own migration, and make the `WHERE` skip rows that are already done |

On a new or small table, the plain statement is the better choice.

### `CREATE INDEX CONCURRENTLY`

- Put it alone in its file. Flyway then runs the file outside a transaction, and refuses a file that mixes both kinds.
- Set `spring.flyway.postgresql.transactional-lock: false` in `application.yml` first. With the default, Flyway's own open
  transaction holds the lock that the index build waits for, and the migration hangs forever without an error.
- A failed build leaves an `INVALID` index behind. Drop it before you retry.
