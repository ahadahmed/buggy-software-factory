import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { applyMigrations } from "@/lib/storage/db/migrations.mjs";
import { SqlCardStore } from "@/lib/storage/server/sql-card-store";

export type TestDatabase = {
  // Raw access, to set up data the app would never write.
  client: Client;
  store: SqlCardStore;
  close: () => void;
};

// A new, migrated database in its own temporary file. Never local.db.
export async function createTestDatabase(): Promise<TestDatabase> {
  const dir = mkdtempSync(join(tmpdir(), "cards-test-"));
  const client = createClient({ url: `file:${join(dir, "test.db")}` });
  const db = drizzle(client);
  await applyMigrations(db, "drizzle");
  return {
    client,
    store: new SqlCardStore(db),
    close: () => {
      client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
