import { asc, sql, type SQL } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { MAX_CARDS } from "@/lib/card-schema";
import { backupSizeProblem, parseBackup, serializeBackup } from "../backup";
import { cards, meta } from "../db/schema";
import {
  CardChangedError,
  CardNotFoundError,
  DataChangedError,
  InvalidCsvError,
  NewerDataError,
  UnreadableDataError,
} from "../errors";
import {
  DATABASE_VERSION,
  MAX_HISTORY,
  isCard,
} from "../stored-data";
import {
  STATUSES,
  type Backup,
  type BoardData,
  type Card,
  type CardEdits,
  type CardWithHistory,
  type HistoryEntry,
  type NewCard,
  type RestorePlan,
  type Status,
} from "../types";

type Database = LibSQLDatabase<Record<string, never>>;
type Row = typeof cards.$inferSelect;
type MetaRow = Record<string, unknown>;

// The fields a card has, in the order a backup lists them.
const FIELDS = ["company", "role", "link", "notes", "followUpDate"] as const;

// SQL true when the stored data is in the format this version writes. Every
// write includes it, so a write never lands in data a newer version changed.
const writable = sql`(SELECT ${meta.dataVersion} FROM ${meta} WHERE ${meta.id} = 1) = ${DATABASE_VERSION}`;

// SQL true for a row this version shows as a card: a known status, and a
// history that is a JSON list. (The entries are checked when read.)
const shown = sql`${cards.status} IN (${sql.join(
  STATUSES.map((status) => sql`${status}`),
  sql`, `,
)}) AND CASE WHEN json_valid(${cards.history}) THEN json_type(${cards.history}) = 'array' ELSE 0 END`;

// The stored history: the parsed list, or the stored text when it is not JSON,
// so that a backup keeps it as it is.
function readHistory(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// Row to stored entry. The entry may not be a valid card.
function toEntry(row: Row): Record<string, unknown> {
  const entry: Record<string, unknown> = {
    id: row.id,
    company: row.company,
    role: row.role,
    link: row.link,
    notes: row.notes,
    status: row.status,
  };
  if (row.followUpDate !== null) entry.followUpDate = row.followUpDate;
  entry.history = readHistory(row.history);
  return entry;
}

function toRow(card: Card, position: number, history: HistoryEntry[]): Row {
  return {
    id: card.id,
    company: card.company,
    role: card.role,
    link: card.link,
    notes: card.notes,
    status: card.status,
    followUpDate: card.followUpDate ?? null,
    position,
    history: JSON.stringify(history),
  };
}

// In chunks, to stay under SQLite's limit on bound values.
async function insertRows(db: Pick<Database, "insert">, rows: Row[]) {
  for (let start = 0; start < rows.length; start += 100) {
    await db.insert(cards).values(rows.slice(start, start + 100));
  }
}

type Name = { company: string; role: string };

// The names of the cards shown on the board.
const readNames = sql`SELECT ${cards.company}, ${cards.role} FROM ${cards} WHERE ${shown}`;

// How many of the added cards match one on the board, by company and role
// ignoring case and outer spaces.
function countMatches(existing: Name[], added: Name[]): number {
  const key = (card: Name) =>
    JSON.stringify(
      [card.company, card.role].map((text) => String(text).trim().toLowerCase()),
    );
  const names = new Set(existing.map(key));
  return added.filter((card) => names.has(key(card))).length;
}

// Throws when the board cannot take this many more.
function checkRoom(stored: number, added: number) {
  if (stored + added > MAX_CARDS) {
    const n = (value: number) => value.toLocaleString("en-US");
    throw new InvalidCsvError(
      `The board keeps at most ${n(MAX_CARDS)} cards. It has ${n(stored)} and the file has ${n(added)}.`,
    );
  }
}

// The stored value of a field, for comparison in SQL.
const stored = (card: Card, field: (typeof FIELDS)[number]) =>
  field === "followUpDate" ? (card.followUpDate ?? null) : card[field];

const column = {
  company: cards.company,
  role: cards.role,
  link: cards.link,
  notes: cards.notes,
  followUpDate: cards.followUpDate,
} as const;

// How many of the stored histories have an entry that the restored card with
// the same id does not have, or that have entries and no restored card.
function countHistoryLost(
  stored: { id: string; history: string }[],
  restored: CardWithHistory[],
): number {
  const key = (entry: unknown) => {
    const { status, at } = entry as HistoryEntry;
    return JSON.stringify([status, at]);
  };
  const kept = new Map(
    restored.map((card) => [card.id, new Set(card.history.map(key))]),
  );
  return stored.filter(({ id, history }) => {
    const entries = readHistory(history);
    if (!Array.isArray(entries) || entries.length === 0) return false;
    const keep = kept.get(id);
    return !keep || entries.some((entry) => !keep.has(key(entry)));
  }).length;
}

// A change token: differs after any change to the cards or the meta row.
const tokenOf = (row: MetaRow | undefined) => JSON.stringify(row ?? null);

// Checks the meta row. Throws when this version cannot use the data.
function checkMeta(row: MetaRow | undefined): void {
  const version = row?.data_version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new UnreadableDataError(
      "Stored data cannot be read. Refusing to overwrite it.",
    );
  }
  if (version > DATABASE_VERSION) {
    throw new NewerDataError(
      `Stored data is version ${version}, newer than supported version ${DATABASE_VERSION}. Refusing to overwrite it.`,
    );
  }
  if (version !== DATABASE_VERSION) {
    throw new UnreadableDataError(
      `Stored data is version ${version}, which this version cannot write.`,
    );
  }
}

const readMeta = sql`SELECT * FROM ${meta} WHERE ${meta.id} = 1`;

const changed = () =>
  new CardChangedError("The card was changed elsewhere after it was shown.");
const notFound = (id: string) => new CardNotFoundError(`No card with id ${id}`);

// The entries shown as cards.
const readable = (entries: Record<string, unknown>[]) =>
  entries.filter(isCard);

/**
 * Card data in a SQL database (libSQL). Server only. Inputs are assumed to be
 * validated already (see handlers.ts). Every change is one statement or one
 * transaction, and is conditional on what the caller last saw, so a stale view
 * never overwrites a newer change.
 *
 * Each card keeps its status history. Adding a card writes the first entry and
 * a move to another status appends one, in the same statement as the change,
 * so a refused or failed change records nothing. `now` is the clock for those
 * entries; tests pass a fixed one.
 */
export class SqlCardStore {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  // A history entry for a change made now.
  private entry(status: Status): HistoryEntry {
    return { status, at: this.now().toISOString() };
  }

  private async metaRow(db: Pick<Database, "all"> = this.db) {
    return (await db.all<MetaRow>(readMeta))[0];
  }

  // The current change token.
  async token(): Promise<string> {
    return tokenOf(await this.metaRow());
  }

  async readBoard(): Promise<BoardData> {
    const [metaRows, rows] = await this.db.batch([
      this.db.all<MetaRow>(readMeta),
      this.db.select().from(cards).orderBy(asc(cards.position), asc(cards.id)),
    ]);
    checkMeta(metaRows[0]);
    const entries = rows.map(toEntry);
    const shownCards = readable(entries);
    return {
      cards: shownCards,
      unreadable: entries.length - shownCards.length,
      token: tokenOf(metaRows[0]),
    };
  }

  // Whether a card with this id is shown on the board.
  private async isShown(id: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: cards.id })
      .from(cards)
      .where(sql`${cards.id} = ${id} AND ${shown}`);
    return rows.length > 0;
  }

  // Runs a conditional write and reads the token in one transaction. When it
  // changed nothing, checks the meta row (which throws for data this version
  // cannot write) and then says why: `existing` for a card that is there, or
  // `missing` for one that is not. Null means the no-op is fine.
  private async write(
    statement: SQL,
    id: string,
    errors: { existing: Error | null; missing: Error | null },
  ): Promise<string> {
    const [result, metaRows] = await this.db.batch([
      this.db.run(statement),
      this.db.all<MetaRow>(readMeta),
    ]);
    if (result.rowsAffected > 0) return tokenOf(metaRows[0]);

    checkMeta(metaRows[0]);
    const error = (await this.isShown(id)) ? errors.existing : errors.missing;
    if (error) throw error;
    return tokenOf(metaRows[0]);
  }

  // Adds a new card at the end, with the first history entry. Never replaces
  // a stored card with the same id, shown or not: that throws CardChangedError.
  async addCard(card: Card): Promise<string> {
    const row = toRow(card, 0, [this.entry(card.status)]);
    const taken = new CardChangedError(`A card with id ${card.id} is already stored.`);
    return this.write(
      sql`INSERT INTO ${cards} (id, company, role, link, notes, status, follow_up_date, position, history)
        SELECT ${row.id}, ${row.company}, ${row.role}, ${row.link}, ${row.notes}, ${row.status}, ${row.followUpDate},
          (SELECT COALESCE(MAX(position), 0) + 1 FROM ${cards}), ${row.history}
        WHERE ${writable} AND NOT EXISTS (SELECT 1 FROM ${cards} WHERE id = ${row.id})`,
      card.id,
      { existing: taken, missing: taken },
    );
  }

  // Changes the given fields, only where they still hold the values in `base`,
  // the card as the user saw it. Fields changed elsewhere and not edited here
  // are kept.
  async updateCard(id: string, edits: CardEdits, base: Card): Promise<string> {
    const fields = FIELDS.filter((field) => field in edits);
    const unchanged = fields.map(
      (field) => sql` AND ${column[field]} IS ${stored(base, field)}`,
    );
    const where = sql`${cards.id} = ${id} AND ${shown} AND ${writable}${sql.join(unchanged)}`;
    if (fields.length === 0) {
      // Nothing to change: only check that the card is still there.
      checkMeta(await this.metaRow());
      if (!(await this.isShown(id))) throw notFound(id);
      return this.token();
    }
    const set = sql.join(
      fields.map(
        (field) =>
          sql`${sql.identifier(column[field].name)} = ${field === "followUpDate" ? (edits.followUpDate ?? null) : edits[field]}`,
      ),
      sql`, `,
    );
    return this.write(sql`UPDATE ${cards} SET ${set} WHERE ${where}`, id, {
      existing: changed(),
      missing: notFound(id),
    });
  }

  // Moves the card, only when it is still in `from`, and appends the new status
  // to its history unless it stays where it was. A full history drops its
  // oldest entry first.
  async moveCard(id: string, status: Status, from: Status): Promise<string> {
    const entry = sql`json(${JSON.stringify(this.entry(status))})`;
    const append =
      status === from
        ? sql``
        : sql`, history = json_insert(
            CASE WHEN json_array_length(${cards.history}) >= ${MAX_HISTORY}
              THEN json_remove(${cards.history}, '$[0]')
              ELSE ${cards.history} END,
            '$[#]', ${entry})`;
    return this.write(
      sql`UPDATE ${cards} SET status = ${status}${append}
        WHERE ${cards.id} = ${id} AND ${cards.status} = ${from} AND ${shown} AND ${writable}`,
      id,
      { existing: changed(), missing: notFound(id) },
    );
  }

  // Deletes the card, only when it is still exactly `base`. A card that is
  // already gone is not an error.
  async deleteCard(id: string, base: Card): Promise<string> {
    const same = sql.join(
      FIELDS.map((field) => sql` AND ${column[field]} IS ${stored(base, field)}`),
    );
    return this.write(
      sql`DELETE FROM ${cards}
        WHERE ${cards.id} = ${id} AND ${cards.status} = ${base.status} AND ${writable}${same}`,
      id,
      { existing: changed(), missing: null },
    );
  }

  // Everything stored. When this version cannot read it, the raw rows instead.
  async exportBackup(): Promise<Backup> {
    const [metaRows, rows] = await this.db.batch([
      this.db.all<MetaRow>(readMeta),
      this.db.select().from(cards).orderBy(asc(cards.position), asc(cards.id)),
    ]);
    try {
      checkMeta(metaRows[0]);
    } catch (error) {
      if (!(error instanceof UnreadableDataError || error instanceof NewerDataError)) {
        throw error;
      }
      return {
        readable: false,
        text: `${JSON.stringify({ meta: metaRows[0] ?? null, cards: rows }, null, 2)}\n`,
      };
    }
    const entries = rows.map(toEntry);
    const text = serializeBackup(entries);
    return {
      readable: true,
      text,
      unrestorable: entries.length - readable(entries).length,
      tooLarge: backupSizeProblem(text) !== null,
    };
  }

  // Says what restoring `text` would replace. Writes nothing. Refuses data from
  // a newer version, which a restore must not overwrite.
  async planRestore(text: string): Promise<RestorePlan> {
    const { cards: restored } = parseBackup(text);
    const [metaRows, counts, histories] = await this.db.batch([
      this.db.all<MetaRow>(readMeta),
      this.db.all<{ total: number; shown: number }>(
        sql`SELECT COUNT(*) AS total, COALESCE(SUM(${shown}), 0) AS shown FROM ${cards}`,
      ),
      this.db.all<{ id: string; history: string }>(
        sql`SELECT ${cards.id}, ${cards.history} FROM ${cards} WHERE ${shown}`,
      ),
    ]);
    let current: RestorePlan["current"];
    try {
      checkMeta(metaRows[0]);
      const { total, shown: shownCount } = counts[0];
      current = {
        cards: shownCount,
        unreadable: total - shownCount,
        historyLost: countHistoryLost(histories, restored),
      };
    } catch (error) {
      if (!(error instanceof UnreadableDataError)) throw error;
      current = null;
    }
    return { cards: restored, current, text, snapshot: tokenOf(metaRows[0]) };
  }

  // Replaces every stored card with the backup, with the history it holds, in
  // one transaction, only when nothing changed since the plan was made.
  async applyRestore(text: string, snapshot: string): Promise<string> {
    const { cards: restored } = parseBackup(text);
    return this.replaceAll(restored, async (row) => {
      if (tokenOf(row) !== snapshot) {
        throw new DataChangedError(
          "The stored data changed after the restore was planned.",
        );
      }
      try {
        checkMeta(row);
      } catch (error) {
        // Unreadable data may be replaced, as the plan said. Newer data not.
        if (!(error instanceof UnreadableDataError)) throw error;
      }
    });
  }

  // Says how many of the cards match one already shown (see countMatches).
  // Writes nothing. Refuses more cards than
  // there is room for, and data this version cannot write.
  async planCsvImport(added: NewCard[]): Promise<{ duplicates: number }> {
    const [metaRows, counts, names] = await this.db.batch([
      this.db.all<MetaRow>(readMeta),
      this.db.all<{ total: number }>(sql`SELECT COUNT(*) AS total FROM ${cards}`),
      this.db.all<Name>(readNames),
    ]);
    checkMeta(metaRows[0]);
    checkRoom(counts[0].total, added.length);
    return { duplicates: countMatches(names, added) };
  }

  // Adds all the cards at the end in one transaction, or none, each with a
  // first history entry at this time. Never changes a stored card. When any
  // of their ids is already stored, this same request ran before (a repeated
  // click, or a retry after a lost answer): writes nothing.
  // Given `duplicates`, the matches the user confirmed, throws DataChangedError
  // without writing when that is no longer how many cards match.
  async addCards(added: Card[], duplicates?: number): Promise<string> {
    return this.db.transaction(async (tx) => {
      const row = await this.metaRow(tx);
      checkMeta(row);
      const [{ repeated }] = await tx.all<{ repeated: number }>(
        sql`SELECT EXISTS (SELECT 1 FROM ${cards} WHERE ${cards.id} IN (${sql.join(
          added.map((card) => sql`${card.id}`),
          sql`, `,
        )})) AS repeated`,
      );
      // Before counting matches: the cards of a repeat would match themselves.
      if (repeated) return tokenOf(row);
      if (
        duplicates !== undefined &&
        countMatches(await tx.all<Name>(readNames), added) !== duplicates
      ) {
        throw new DataChangedError(
          "The matching cards changed after the import was planned.",
        );
      }

      const [{ total, last }] = await tx.all<{ total: number; last: number }>(
        sql`SELECT COUNT(*) AS total, COALESCE(MAX(position), 0) AS last FROM ${cards}`,
      );
      checkRoom(total, added.length);
      await insertRows(
        tx,
        added.map((card, index) =>
          toRow(card, last + index + 1, [this.entry(card.status)]),
        ),
      );
      return tokenOf(await this.metaRow(tx));
    });
  }

  // Copies cards into an empty database. They were kept before the history
  // existed, so they start with none. Throws DataChangedError when any card,
  // readable or not, is already stored.
  async importCards(imported: Card[]): Promise<string> {
    const cardsWithHistory = imported.map((card) => ({ ...card, history: [] }));
    return this.replaceAll(cardsWithHistory, async (row, tx) => {
      checkMeta(row);
      const [{ total }] = await tx.all<{ total: number }>(
        sql`SELECT COUNT(*) AS total FROM ${cards}`,
      );
      if (total > 0) {
        throw new DataChangedError("Cards are already stored.");
      }
    });
  }

  private async replaceAll(
    replacement: CardWithHistory[],
    check: (row: MetaRow | undefined, tx: Pick<Database, "all">) => Promise<void>,
  ): Promise<string> {
    return this.db.transaction(async (tx) => {
      const row = await this.metaRow(tx);
      await check(row, tx);
      await tx.delete(cards);
      await insertRows(
        tx,
        replacement.map((card, index) => toRow(card, index + 1, card.history)),
      );
      // Also repairs a missing or unreadable meta row. The revision always
      // moves on, so other clients see the change.
      await tx.run(sql`INSERT INTO ${meta} (id, data_version, revision)
        VALUES (1, ${DATABASE_VERSION}, 1)
        ON CONFLICT(id) DO UPDATE SET data_version = ${DATABASE_VERSION},
          revision = CASE WHEN typeof(revision) = 'integer' THEN revision + 1 ELSE 1 END`);
      return tokenOf(await this.metaRow(tx));
    });
  }
}
