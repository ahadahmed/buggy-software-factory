// Applies the migrations in drizzle/ to the database this environment uses,
// chosen by lib/storage/db/target.mjs from VERCEL_ENV:
// - On Vercel, `npm run build` runs this after `next build` succeeds, so a
//   production build writes to the production database and a preview build to
//   the preview database, before the new deployment takes traffic.
// - Anywhere else it migrates the local file (local.db by default).
// It applies only additive migrations (see migrations.mjs) and prints no URL
// or token.

import { drizzle } from "drizzle-orm/libsql";
import { applyMigrations } from "../lib/storage/db/migrations.mjs";
import { databaseTarget } from "../lib/storage/db/target.mjs";

const target = databaseTarget(process.env);
// Remote databases over HTTPS, as the deployed app reaches them.
const client =
  target.environment === "local"
    ? (await import("@libsql/client")).createClient({ url: target.url })
    : (await import("@libsql/client/web")).createClient({
        url: target.url,
        authToken: target.authToken,
      });

try {
  console.log(`Applying migrations to the ${target.environment} database.`);
  await applyMigrations(drizzle(client));
  console.log(`The ${target.environment} database is up to date.`);
} finally {
  client.close();
}
