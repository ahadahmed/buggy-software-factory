import "server-only";
import { drizzle } from "drizzle-orm/libsql";
import { applyMigrations } from "../db/migrations.mjs";
import { databaseEnvironment, databaseTarget } from "../db/target.mjs";
import { SqlCardStore } from "./sql-card-store";

let opening: Promise<SqlCardStore> | undefined;

// The store for this server process, opened on first use. The only place the
// app reads the database variables.
export function getServerStore(): Promise<SqlCardStore> {
  opening ??= open().catch((error) => {
    // Try again on the next request, for example after a variable is added.
    opening = undefined;
    throw error;
  });
  return opening;
}

async function open(): Promise<SqlCardStore> {
  const target = databaseTarget(process.env);
  // A remote database is reached over HTTPS by the pure JavaScript client, so
  // a deployment never loads the native SQLite module that local files need.
  const client =
    target.environment === "local"
      ? (await import("@libsql/client")).createClient({ url: target.url })
      : (await import("@libsql/client/web")).createClient({
          url: target.url,
          authToken: target.authToken,
        });
  const db = drizzle(client);
  // A local file is migrated here, so `npm run dev` works on a new checkout.
  // Remote databases are migrated only by scripts/migrate.mjs, in a build.
  if (target.environment === "local") await applyMigrations(db);
  return new SqlCardStore(db);
}

// Which database this deployment uses: "production", "preview" or "local".
// Reads no secret. End-to-end tests check it before they write anything.
export function serverDatabaseEnvironment() {
  return databaseEnvironment(process.env);
}
