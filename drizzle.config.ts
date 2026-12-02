import { defineConfig } from "drizzle-kit";

// Used only to generate migrations (`npm run db:generate`), which needs no
// database. Migrations are applied by scripts/migrate.mjs.
export default defineConfig({
  dialect: "turso",
  schema: "./lib/storage/db/schema.ts",
  out: "./drizzle",
});
