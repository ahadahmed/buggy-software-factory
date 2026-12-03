import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// One row per card. `status` is plain text, not a CHECK constraint, so that a
// row this version cannot show (for example a status added by a newer version)
// is kept and counted rather than refused.
export const cards = sqliteTable("cards", {
  id: text("id").primaryKey(),
  company: text("company").notNull(),
  role: text("role").notNull(),
  link: text("link").notNull(),
  notes: text("notes").notNull(),
  status: text("status").notNull(),
  // "YYYY-MM-DD", or null when no follow-up is planned.
  followUpDate: text("follow_up_date"),
  // Board order: new cards go last.
  position: integer("position").notNull(),
  // The status history, a JSON list of { status, at } entries, oldest first.
  // Cards stored before it was added have an empty list.
  history: text("history").notNull().default("[]"),
});

// A single row (id 1).
// - dataVersion: the database format, DATABASE_VERSION in stored-data.ts (not
//   the backup format, CURRENT_VERSION). A newer app raises it only for a
//   change older versions must not write through; they then refuse every
//   change. The history column did not raise it.
// - revision: raised by triggers on every insert, update and delete of a card
//   (see the first migration), so a client can tell that something changed.
export const meta = sqliteTable("meta", {
  id: integer("id").primaryKey(),
  dataVersion: integer("data_version").notNull(),
  revision: integer("revision").notNull(),
});
