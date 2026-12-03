// @vitest-environment node
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, describe, expect, it } from "vitest";
import { SqlCardStore } from "../server/sql-card-store";
import {
  applyMigrations,
  checkMigrations,
  statementProblem,
} from "./migrations.mjs";

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "migrations-test-"));
  dirs.push(dir);
  return dir;
}

function database() {
  const client = createClient({ url: `file:${join(tempDir(), "test.db")}` });
  return { client, db: drizzle(client) };
}

describe("statementProblem", () => {
  it.each([
    "CREATE TABLE `x` (`id` text)",
    "CREATE INDEX `x_id` ON `x` (`id`)",
    "CREATE UNIQUE INDEX `x_id` ON `x` (`id`)",
    "ALTER TABLE `cards` ADD `salary` text",
    "ALTER TABLE `cards` ADD COLUMN `salary` text",
    "INSERT INTO `meta` VALUES (1, 2, 0)",
    "INSERT OR IGNORE INTO `meta` VALUES (1, 2, 0)",
    "-- a comment\nCREATE TABLE `x` (`id` text)",
    "CREATE TRIGGER t AFTER INSERT ON cards BEGIN UPDATE meta SET revision = revision + 1; END",
    "UPDATE `meta` SET `data_version` = 3 WHERE `id` = 1;",
    "UPDATE meta SET data_version = 3",
    "",
  ])("allows %j", (statement) => {
    expect(statementProblem(statement)).toBeNull();
  });

  it.each([
    "DROP TABLE `cards`",
    "drop index `x`",
    "DELETE FROM `cards`",
    "UPDATE `cards` SET `notes` = ''",
    "UPDATE `meta` SET `revision` = 0",
    "UPDATE `meta` SET `data_version` = 3, `revision` = 0",
    "UPDATE `meta` SET `data_version` = 3 WHERE 1; DROP TABLE `cards`",
    "ALTER TABLE `cards` RENAME TO `old`",
    "ALTER TABLE `cards` DROP COLUMN `notes`",
    "ALTER TABLE `cards` RENAME COLUMN `notes` TO `note`",
    "INSERT OR REPLACE INTO `meta` VALUES (1, 2, 0)",
    "PRAGMA foreign_keys=OFF",
    "/* hidden */ DROP TABLE `cards`",
    "CREATE TRIGGER t AFTER INSERT ON cards BEGIN DELETE FROM cards; END",
    "CREATE TABLE `x` (`id` text); DROP TABLE `cards`;",
    "INSERT INTO `meta` VALUES (1, 2, 0); UPDATE `cards` SET `notes` = ''",
    "CREATE TRIGGER t AFTER INSERT ON cards BEGIN UPDATE meta SET revision = 1; END; UPDATE cards SET notes = ''",
  ])("refuses %j", (statement) => {
    expect(statementProblem(statement)).not.toBeNull();
  });
});

describe("the migrations in drizzle/", () => {
  it("are all additive", () => {
    expect(checkMigrations("drizzle").length).toBeGreaterThan(0);
  });
});

describe("applyMigrations", () => {
  it("creates the tables, the meta row and the revision triggers", async () => {
    const { client, db } = database();
    await applyMigrations(db, "drizzle");

    expect((await client.execute("SELECT * FROM meta")).rows).toEqual([
      // The database format stays at version 2: the history column is only
      // added, so versions before it keep working on the same database.
      expect.objectContaining({ id: 1, data_version: 2, revision: 0 }),
    ]);
    await client.execute(
      "INSERT INTO cards VALUES ('1', 'Acme', 'Dev', '', '', 'Saved', NULL, 1, '[]')",
    );
    await client.execute("UPDATE cards SET role = 'Lead'");
    await client.execute("DELETE FROM cards");
    expect((await client.execute("SELECT revision FROM meta")).rows[0]).toEqual(
      expect.objectContaining({ revision: 3 }),
    );
  });

  it("changes nothing when run again", async () => {
    const { client, db } = database();
    await applyMigrations(db, "drizzle");
    await client.execute(
      "INSERT INTO cards VALUES ('1', 'Acme', 'Dev', '', '', 'Saved', NULL, 1, '[]')",
    );
    await applyMigrations(db, "drizzle");
    expect((await client.execute("SELECT id FROM cards")).rows).toHaveLength(1);
    expect((await client.execute("SELECT * FROM meta")).rows).toHaveLength(1);
  });

  it("upgrades a version 2 database that holds cards: they keep their fields and start with no history", async () => {
    // The folder as it was before the status history: the first migration only.
    const folder = join(tempDir(), "drizzle");
    cpSync("drizzle", folder, { recursive: true });
    const journalFile = join(folder, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalFile, "utf8"));
    writeFileSync(
      journalFile,
      JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }),
    );
    const { client, db } = database();
    await applyMigrations(db, folder);
    expect((await client.execute("SELECT data_version FROM meta")).rows[0]).toEqual(
      expect.objectContaining({ data_version: 2 }),
    );
    await client.execute(
      "INSERT INTO cards VALUES ('1', 'Acme', 'Dev', 'https://example.com', 'call', 'Applied', '2026-06-14', 1)",
    );
    await client.execute("UPDATE meta SET revision = 7");

    await applyMigrations(db, "drizzle");

    expect((await client.execute("SELECT * FROM meta")).rows).toEqual([
      expect.objectContaining({ id: 1, data_version: 2, revision: 7 }),
    ]);
    expect((await new SqlCardStore(db).readBoard()).cards).toEqual([
      {
        id: "1",
        company: "Acme",
        role: "Dev",
        link: "https://example.com",
        notes: "call",
        status: "Applied",
        followUpDate: "2026-06-14",
        history: [],
      },
    ]);
  });

  it("refuses a destructive migration before touching the database", async () => {
    const folder = join(tempDir(), "drizzle");
    cpSync("drizzle", folder, { recursive: true });
    writeFileSync(join(folder, "0000_init.sql"), "DROP TABLE `cards`;");
    const { client, db } = database();
    await expect(applyMigrations(db, folder)).rejects.toThrow(
      /could destroy data/,
    );
    expect(
      (await client.execute("SELECT name FROM sqlite_master")).rows,
    ).toEqual([]);
  });

  it("fails when an applied migration was changed afterwards", async () => {
    const folder = join(tempDir(), "drizzle");
    cpSync("drizzle", folder, { recursive: true });
    const { db } = database();
    await applyMigrations(db, folder);
    writeFileSync(
      join(folder, "0000_init.sql"),
      "CREATE TABLE `other` (`id` text);",
    );
    await expect(applyMigrations(db, folder)).rejects.toThrow(/not applied/);
  });
});
