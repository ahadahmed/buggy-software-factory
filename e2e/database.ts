import { createClient } from "@libsql/client";
import { DATABASE_VERSION } from "../lib/storage/stored-data";

// The database file the locally served app uses during end-to-end runs. Never
// local.db, so a run does not touch cards kept for `npm run dev`.
export const E2E_DATABASE_FILE = "local-e2e.db";

// Runs SQL on the local end-to-end database. Only for local runs: a deployment's
// database is reached only through the app.
export async function localSql(...statements: string[]): Promise<void> {
  if (process.env.BASE_URL) {
    throw new Error("Refusing to open a database file for a deployed app.");
  }
  const client = createClient({ url: `file:${E2E_DATABASE_FILE}` });
  try {
    for (const statement of statements) await client.execute(statement);
  } finally {
    client.close();
  }
}

// An empty, readable board.
export const resetLocalDatabase = () =>
  localSql(
    "DELETE FROM cards",
    `UPDATE meta SET data_version = ${DATABASE_VERSION}`,
  );
