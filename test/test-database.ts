import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { applyMigrations } from "@/lib/storage/db/migrations.mjs";
import { SqlCardStore } from "@/lib/storage/server/sql-card-store";

// The time the test store's clock shows until a test sets another.
export const TEST_TIME = "2026-12-01T09:00:00.000Z";

export type TestDatabase = {
  // Raw access, to set up data the app would never write.
  client: Client;
  store: SqlCardStore;
  // Sets the store's clock, which writes the times in card histories.
  setTime: (iso: string) => void;
  close: () => void;
};

// A new, migrated database in its own temporary file. Never local.db.
export async function createTestDatabase(): Promise<TestDatabase> {
  const dir = mkdtempSync(join(tmpdir(), "cards-test-"));
  const client = createClient({ url: `file:${join(dir, "test.db")}` });
  const db = drizzle(client);
  await applyMigrations(db, "drizzle");
  let time = TEST_TIME;
  return {
    client,
    store: new SqlCardStore(db, () => new Date(time)),
    setTime: (iso) => {
      time = iso;
    },
    close: () => {
      client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
