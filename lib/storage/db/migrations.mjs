// Applies the SQL migrations in drizzle/ and refuses any that could destroy
// data. Plain JavaScript, shared by scripts/migrate.mjs (remote databases,
// during a Vercel build) and the app (local files only).

import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/libsql/migrator";
import { sql } from "drizzle-orm";

export const MIGRATIONS_FOLDER = "drizzle";

// Statements a migration may run. Everything else, such as DROP, DELETE,
// UPDATE (but for the data version), RENAME, INSERT OR REPLACE and PRAGMA, is
// refused. Drizzle Kit rebuilds a SQLite table (CREATE, copy, DROP, RENAME) for
// many column changes, so such a change has to be written by hand as new
// columns or tables instead.
const ALLOWED = [
  /^CREATE TABLE\b/i,
  /^CREATE (UNIQUE )?INDEX\b/i,
  /^CREATE TRIGGER\b/i,
  /^ALTER TABLE\s+\S+\s+ADD( COLUMN)?\b/i,
  /^INSERT (OR IGNORE )?INTO\b/i,
  // Raising the card format version, the one update a migration may make.
  /^UPDATE\s+`?meta`?\s+SET\s+`?data_version`?\s*=\s*\d+\s*(WHERE\s+`?id`?\s*=\s*1\s*)?;?$/i,
];

// Words that must not appear in a trigger body, which runs on later writes.
const TRIGGER_FORBIDDEN = /\b(DROP|DELETE|ALTER)\b/i;

function withoutComments(statement) {
  return statement
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .trim();
}

/**
 * Why a migration statement could destroy data, or null when it cannot.
 * @param {string} statement
 * @returns {string | null}
 */
export function statementProblem(statement) {
  const text = withoutComments(statement);
  if (text === "") return null;
  if (!ALLOWED.some((pattern) => pattern.test(text))) {
    return `not an additive statement: ${text.split(/\s+/).slice(0, 4).join(" ")}`;
  }
  if (/^CREATE TRIGGER\b/i.test(text)) {
    // One trigger, ending at its only END: nothing may follow it.
    if (!/\bEND\s*;?$/i.test(text) || text.match(/\bEND\b/gi).length !== 1) {
      return "a trigger followed by another statement";
    }
    if (TRIGGER_FORBIDDEN.test(text.slice(text.search(/\bBEGIN\b/i)))) {
      return "a trigger that drops, deletes or alters";
    }
  } else if (text.replace(/;\s*$/, "").includes(";")) {
    // Checked one at a time, so each must be on its own.
    return "more than one statement without a breakpoint between them";
  }
  return null;
}

/**
 * Throws unless every migration in the folder is additive.
 * @param {string} folder
 */
export function checkMigrations(folder = MIGRATIONS_FOLDER) {
  const migrations = readMigrationFiles({ migrationsFolder: folder });
  migrations.forEach((migration, index) => {
    for (const statement of migration.sql) {
      const problem = statementProblem(statement);
      if (problem) {
        throw new Error(
          `Migration ${index} in ${folder} could destroy data (${problem}). Migrations must only add.`,
        );
      }
    }
  });
  return migrations;
}

/**
 * Applies the pending migrations in one transaction, then checks that every
 * migration in the folder is recorded as applied. Drizzle skips a migration
 * whose timestamp is older than the last one applied, which can happen when
 * branches add migrations to a shared preview database; that fails here
 * rather than silently.
 * @param {import("drizzle-orm/libsql").LibSQLDatabase<any>} db
 * @param {string} folder
 */
export async function applyMigrations(db, folder = MIGRATIONS_FOLDER) {
  const migrations = checkMigrations(folder);
  await migrate(db, { migrationsFolder: folder });
  const applied = new Set(
    (
      await db.values(sql`SELECT hash FROM __drizzle_migrations`)
    ).map((row) => String(row[0])),
  );
  const missing = migrations.filter((m) => !applied.has(m.hash)).length;
  if (missing > 0) {
    throw new Error(
      `${missing} migration(s) in ${folder} are not applied, or were changed after they were applied. Nothing was dropped; check the __drizzle_migrations table by hand.`,
    );
  }
}
