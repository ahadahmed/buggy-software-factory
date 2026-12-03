// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, TEST_TIME, type TestDatabase } from "@/test/test-database";
import {
  CardChangedError,
  CardNotFoundError,
  DataChangedError,
  InvalidBackupError,
  InvalidCsvError,
  NewerDataError,
  UnreadableDataError,
} from "../errors";
import { MAX_BACKUP_BYTES } from "@/lib/card-schema";
import { backupSizeProblem } from "../backup";
import {
  CURRENT_VERSION,
  DATABASE_VERSION,
  MAX_HISTORY,
  cardFields,
} from "../stored-data";
import type { Card, CardWithHistory } from "../types";

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "https://example.com/job",
  notes: "",
  status: "Saved",
  ...overrides,
});

const backupOf = (cards: unknown[], version = 2) =>
  JSON.stringify({ version, cards });

let test: TestDatabase;
beforeEach(async () => {
  test = await createTestDatabase();
});
afterEach(() => test.close());

const store = () => test.store;
// The cards without their history, which the tests under "status history"
// check.
const withoutHistory = (shown: CardWithHistory): Card => cardFields(shown);
const list = async () => (await store().readBoard()).cards.map(withoutHistory);
const histories = async () =>
  Object.fromEntries(
    (await store().readBoard()).cards.map((c) => [c.id, c.history]),
  );
const sql = (statement: string) => test.client.execute(statement);
// Everything stored, to show that a refused change wrote nothing.
const everything = async () => ({
  cards: (await sql("SELECT * FROM cards ORDER BY position")).rows,
  meta: (await sql("SELECT * FROM meta")).rows,
});
const insertRow = (id: string, status: string) =>
  sql(
    `INSERT INTO cards VALUES ('${id}', 'Bad Co', 'Dev', '', '', '${status}', NULL, 99, '[]')`,
  );

describe("cards", () => {
  it("returns no cards when nothing is stored", async () => {
    expect(await store().readBoard()).toMatchObject({ cards: [], unreadable: 0 });
  });

  it("adds cards and lists them in the order added", async () => {
    await store().addCard(card());
    await store().addCard(card({ id: "2", company: "Globex", followUpDate: "2026-06-14" }));
    expect(await list()).toEqual([
      card(),
      card({ id: "2", company: "Globex", followUpDate: "2026-06-14" }),
    ]);
  });

  it("never replaces a stored card with the same id", async () => {
    await store().addCard(card());
    await expect(store().addCard(card({ company: "Globex" }))).rejects.toThrow(
      CardChangedError,
    );
    expect(await list()).toEqual([card()]);
  });

  it("moves a card that is still where the view showed it", async () => {
    await store().addCard(card());
    await store().moveCard("1", "Interview", "Saved");
    expect((await list())[0].status).toBe("Interview");
  });

  it("does not move a card that was moved elsewhere", async () => {
    await store().addCard(card({ status: "Offer" }));
    await expect(store().moveCard("1", "Interview", "Saved")).rejects.toThrow(
      CardChangedError,
    );
    expect((await list())[0].status).toBe("Offer");
  });

  it("throws when moving a card that does not exist", async () => {
    await expect(store().moveCard("1", "Interview", "Saved")).rejects.toThrow(
      CardNotFoundError,
    );
    expect(await list()).toEqual([]);
  });

  it("deletes a card that is as the view showed it", async () => {
    await store().addCard(card());
    await store().addCard(card({ id: "2" }));
    await store().deleteCard("1", card());
    expect((await list()).map((c) => c.id)).toEqual(["2"]);
  });

  it.each([
    ["edited", { role: "Lead" }],
    ["moved", { status: "Offer" as const }],
    ["given a follow-up date", { followUpDate: "2026-01-01" }],
  ])("does not delete a card that was %s elsewhere", async (_, change) => {
    await store().addCard(card({ ...change }));
    await expect(store().deleteCard("1", card())).rejects.toThrow(
      CardChangedError,
    );
    expect(await list()).toHaveLength(1);
  });

  it("accepts deleting a card that is already gone", async () => {
    await expect(store().deleteCard("1", card())).resolves.toBeTypeOf("string");
  });
});

describe("updateCard", () => {
  it("changes only the given fields", async () => {
    await store().addCard(card({ status: "Offer", notes: "call" }));
    await store().updateCard("1", { role: "Lead" }, card({ status: "Offer", notes: "call" }));
    expect(await list()).toEqual([card({ status: "Offer", notes: "call", role: "Lead" })]);
  });

  it("keeps changes made elsewhere to other fields", async () => {
    await store().addCard(card());
    // Another browser moves the card and changes the notes.
    await store().moveCard("1", "Offer", "Saved");
    await store().updateCard("1", { notes: "elsewhere" }, card({ status: "Offer" }));
    // This view still shows the card as it was.
    await store().updateCard("1", { role: "Lead" }, card());
    expect(await list()).toEqual([
      card({ status: "Offer", notes: "elsewhere", role: "Lead" }),
    ]);
  });

  it("refuses to overwrite a field changed elsewhere", async () => {
    await store().addCard(card());
    await store().updateCard("1", { role: "Elsewhere" }, card());
    const before = await everything();
    await expect(
      store().updateCard("1", { role: "Here" }, card()),
    ).rejects.toThrow(CardChangedError);
    expect(await everything()).toEqual(before);
  });

  it("sets and removes a follow-up date", async () => {
    await store().addCard(card());
    await store().updateCard("1", { followUpDate: "2026-06-14" }, card());
    expect((await list())[0].followUpDate).toBe("2026-06-14");
    await store().updateCard(
      "1",
      { followUpDate: undefined },
      card({ followUpDate: "2026-06-14" }),
    );
    expect(await list()).toEqual([card()]);
  });

  it("does not create a card that is gone", async () => {
    await store().addCard(card({ id: "2" }));
    const before = await everything();
    await expect(store().updateCard("1", { role: "Lead" }, card())).rejects.toThrow(
      CardNotFoundError,
    );
    await expect(store().updateCard("1", {}, card())).rejects.toThrow(
      CardNotFoundError,
    );
    expect(await everything()).toEqual(before);
  });
});

describe("the change token", () => {
  it("changes with every change to a card, and not on reads", async () => {
    const tokens = [await store().token()];
    tokens.push(await store().addCard(card()));
    expect(await store().token()).toBe(tokens[1]);
    tokens.push(await store().moveCard("1", "Offer", "Saved"));
    tokens.push(await store().updateCard("1", { role: "Lead" }, card({ status: "Offer" })));
    tokens.push(await store().deleteCard("1", card({ status: "Offer", role: "Lead" })));
    expect(new Set(tokens).size).toBe(5);
    expect((await store().readBoard()).token).toBe(tokens[4]);
  });
});

describe("rows this version cannot show", () => {
  it("are counted, never listed, and kept through changes", async () => {
    await store().addCard(card());
    await insertRow("bad", "Ghosted");
    expect(await store().readBoard()).toMatchObject({ cards: [card()], unreadable: 1 });
    await store().addCard(card({ id: "2" }));
    await store().deleteCard("1", card());
    expect((await sql("SELECT id FROM cards ORDER BY id")).rows.map((r) => r.id)).toEqual([
      "2",
      "bad",
    ]);
  });

  it("are not changed by edits, moves or deletes", async () => {
    await insertRow("bad", "Saved ");
    const before = await everything();
    const bad = card({ id: "bad" });
    await expect(store().updateCard("bad", { role: "x" }, bad)).rejects.toThrow(CardNotFoundError);
    await expect(store().moveCard("bad", "Offer", "Saved")).rejects.toThrow(CardNotFoundError);
    await store().deleteCard("bad", bad);
    await expect(store().addCard(bad)).rejects.toThrow(CardChangedError);
    expect(await everything()).toEqual(before);
  });
});

describe("data this version cannot use", () => {
  it.each([
    ["from a newer version", "UPDATE meta SET data_version = 99", NewerDataError],
    ["with a broken version", "UPDATE meta SET data_version = 'x'", UnreadableDataError],
    ["without the meta row", "DELETE FROM meta", UnreadableDataError],
  ])("is refused when %s, and never written", async (_, breakIt, error) => {
    await store().addCard(card());
    await sql(breakIt);
    const before = await everything();
    await expect(store().readBoard()).rejects.toThrow(error);
    await expect(store().addCard(card({ id: "2" }))).rejects.toThrow(error);
    await expect(store().updateCard("1", { role: "x" }, card())).rejects.toThrow(error);
    await expect(store().moveCard("1", "Offer", "Saved")).rejects.toThrow(error);
    await expect(store().deleteCard("1", card())).rejects.toThrow(error);
    await expect(store().importCards([card({ id: "2" })])).rejects.toThrow(error);
    expect(await everything()).toEqual(before);
  });
});

describe("backup and restore", () => {
  it("exports every stored entry, including ones it cannot show", async () => {
    await store().addCard(card());
    await insertRow("bad", "Ghosted");
    const backup = await store().exportBackup();
    expect(backup).toMatchObject({ readable: true, unrestorable: 1 });
    expect(JSON.parse(backup.text)).toMatchObject({
      app: "job-tracker",
      version: CURRENT_VERSION,
      cards: [card(), { id: "bad", status: "Ghosted" }],
    });
  });

  it("exports an empty board when nothing is stored", async () => {
    const backup = await store().exportBackup();
    expect(JSON.parse(backup.text).cards).toEqual([]);
  });

  it.each([
    ["from a newer version", "UPDATE meta SET data_version = 99"],
    ["with a broken version", "UPDATE meta SET data_version = 'x'"],
  ])("exports data %s as raw rows, and changes nothing", async (_, breakIt) => {
    await store().addCard(card());
    await sql(breakIt);
    const before = await everything();
    const backup = await store().exportBackup();
    expect(backup.readable).toBe(false);
    expect(JSON.parse(backup.text).cards).toEqual([
      expect.objectContaining({ id: "1", company: "Acme" }),
    ]);
    expect(await everything()).toEqual(before);
  });

  it("restores a backup to the same cards in an empty database", async () => {
    const cards = [card(), card({ id: "2", status: "Offer", followUpDate: "2026-06-14" })];
    for (const c of cards) await store().addCard(c);
    const { text } = await store().exportBackup();

    const other = await createTestDatabase();
    try {
      const plan = await other.store.planRestore(text);
      expect(plan.cards.map(withoutHistory)).toEqual(cards);
      expect(plan.current).toEqual({ cards: 0, unreadable: 0, historyLost: 0 });
      expect((await other.store.readBoard()).cards).toEqual([]);
      await other.store.applyRestore(plan.text, plan.snapshot);
      expect((await other.store.readBoard()).cards).toEqual(
        (await store().readBoard()).cards,
      );
    } finally {
      other.close();
    }
  });

  it("says what a restore would replace, and writes nothing", async () => {
    await store().addCard(card());
    await store().addCard(card({ id: "2" }));
    await insertRow("bad", "Ghosted");
    const before = await everything();
    const plan = await store().planRestore(backupOf([card({ id: "9" })]));
    expect(plan.current).toEqual({ cards: 2, unreadable: 1, historyLost: 2 });
    expect(plan.cards).toEqual([{ ...card({ id: "9" }), history: [] }]);
    expect(await everything()).toEqual(before);
  });

  it("replaces every stored row on restore, and the token changes", async () => {
    await store().addCard(card());
    await insertRow("bad", "Ghosted");
    const plan = await store().planRestore(backupOf([card({ id: "9" })]));
    const token = await store().applyRestore(plan.text, plan.snapshot);
    expect(token).not.toBe(plan.snapshot);
    expect(await store().readBoard()).toEqual({
      cards: [{ ...card({ id: "9" }), history: [] }],
      unreadable: 0,
      token,
    });
  });

  it.each([
    ["text that is not JSON", "{not json"],
    ["a newer version", backupOf([card()], 99)],
    ["one invalid card", backupOf([card(), { ...card({ id: "2" }), status: "x" }])],
    ["two cards with one id", backupOf([card(), card()])],
  ])("refuses to plan a restore from %s, and changes nothing", async (_, text) => {
    await store().addCard(card({ id: "kept" }));
    const before = await everything();
    await expect(store().planRestore(text)).rejects.toThrow(InvalidBackupError);
    expect(await everything()).toEqual(before);
  });

  it("checks the file again when applying, and changes nothing if it fails", async () => {
    await store().addCard(card({ id: "kept" }));
    const before = await everything();
    const plan = await store().planRestore(backupOf([card()]));
    await expect(store().applyRestore("{not json", plan.snapshot)).rejects.toThrow(
      InvalidBackupError,
    );
    expect(await everything()).toEqual(before);
  });

  it("refuses to apply when a card changed after planning", async () => {
    await store().addCard(card({ id: "kept" }));
    const plan = await store().planRestore(backupOf([card()]));
    await store().addCard(card({ id: "added elsewhere" }));
    const changed = await everything();
    await expect(store().applyRestore(plan.text, plan.snapshot)).rejects.toThrow(
      DataChangedError,
    );
    expect(await everything()).toEqual(changed);
  });

  it("replaces data with a broken version only through a plan", async () => {
    await store().addCard(card({ id: "old" }));
    await sql("UPDATE meta SET data_version = 'x'");
    const plan = await store().planRestore(backupOf([card()]));
    expect(plan.current).toBeNull();
    await store().applyRestore(plan.text, plan.snapshot);
    expect(await list()).toEqual([card()]);
  });

  it("repairs a missing meta row through a plan", async () => {
    await sql("DELETE FROM meta");
    const plan = await store().planRestore(backupOf([]));
    expect(plan.current).toBeNull();
    await store().applyRestore(plan.text, plan.snapshot);
    expect(await store().readBoard()).toMatchObject({ cards: [], unreadable: 0 });
  });

  it("never plans or applies a restore over data from a newer version", async () => {
    await store().addCard(card({ id: "newer" }));
    const plan = await store().planRestore(backupOf([card()]));
    await sql("UPDATE meta SET data_version = 99");
    const before = await everything();
    await expect(store().planRestore(backupOf([card()]))).rejects.toThrow(NewerDataError);
    // A plan made before the upgrade also fails.
    await expect(store().applyRestore(plan.text, plan.snapshot)).rejects.toThrow();
    expect(await everything()).toEqual(before);
  });

  it("restores many cards", async () => {
    const cards = Array.from({ length: 250 }, (_, i) => card({ id: String(i) }));
    const plan = await store().planRestore(backupOf(cards));
    await store().applyRestore(plan.text, plan.snapshot);
    expect(await list()).toEqual(cards);
  });
});

describe("importCards", () => {
  it("copies cards into an empty database", async () => {
    const cards = [card(), card({ id: "2", status: "Offer" })];
    await store().importCards(cards);
    expect(await list()).toEqual(cards);
  });

  it.each([
    ["a card", () => store().addCard(card({ id: "9" }))],
    ["a row it cannot show", () => insertRow("bad", "Ghosted")],
  ])("refuses when %s is already stored, and changes nothing", async (_, setUp) => {
    await setUp();
    const before = await everything();
    await expect(store().importCards([card()])).rejects.toThrow(DataChangedError);
    expect(await everything()).toEqual(before);
  });
});

describe("planCsvImport", () => {
  const row = (company: string, role = "Engineer") =>
    ({ company, role, link: "", notes: "", status: "Saved" }) as const;

  it("counts rows matching a card by company and role, and writes nothing", async () => {
    await store().addCard(card({ status: "Offer" }));
    const before = await everything();
    // Case and outer spaces are ignored; other fields do not matter.
    expect(
      await store().planCsvImport([
        row(" ACME ", "engineer"),
        row("Acme"),
        row("Acme", "Designer"),
        row("Globex"),
      ]),
    ).toEqual({ duplicates: 2 });
    expect(await everything()).toEqual(before);
  });

  it("refuses more cards than the board has room for", async () => {
    await store().addCard(card());
    await insertRow("bad", "Ghosted");
    await expect(
      store().planCsvImport(Array.from({ length: 4_999 }, () => row("Globex"))),
    ).rejects.toThrow(
      "The board keeps at most 5,000 cards. It has 2 and the file has 4,999.",
    );
  });

  it("refuses data this version cannot write", async () => {
    await sql("UPDATE meta SET data_version = 99");
    await expect(store().planCsvImport([row("Acme")])).rejects.toThrow(NewerDataError);
  });
});

describe("addCards", () => {
  const many = (count: number, prefix = "new") =>
    Array.from({ length: count }, (_, i) =>
      card({ id: `${prefix}-${i}`, company: `Company ${i}` }),
    );

  it("adds at the end and leaves existing cards as they were", async () => {
    await store().addCard(card({ notes: "mine", status: "Offer" }));
    await insertRow("bad", "Ghosted");
    const before = (await everything()).cards;
    const token = await store().token();

    const added = await store().addCards(many(250));

    expect(added).not.toBe(token);
    expect(added).toBe(await store().token());
    expect((await everything()).cards.slice(0, 2)).toEqual(before);
    expect(await list()).toEqual([
      card({ notes: "mine", status: "Offer" }),
      ...many(250),
    ]);
  });

  it("writes nothing when any card fails to be written", async () => {
    await store().addCard(card());
    // Fails in the second batch of rows, after the first was inserted.
    await sql(
      "CREATE TRIGGER fail AFTER INSERT ON cards WHEN NEW.id = 'new-150' BEGIN SELECT RAISE(ABORT, 'disk full'); END",
    );
    const before = await everything();
    await expect(store().addCards(many(250))).rejects.toThrow();
    expect(await everything()).toEqual(before);
  });

  it("adds when the number of matching cards is as expected", async () => {
    await store().addCard(card({ company: "company 0" }));
    await store().addCards(many(2), 1);
    expect(await list()).toHaveLength(3);
  });

  it.each([
    ["more", 0],
    ["fewer", 2],
  ])("writes nothing when %s cards match than expected", async (_, expected) => {
    await store().addCard(card({ company: "Company 0" }));
    const before = await everything();
    await expect(store().addCards(many(2), expected)).rejects.toThrow(DataChangedError);
    expect(await everything()).toEqual(before);
  });

  it("accepts a repeat although the added cards now match", async () => {
    await store().addCards(many(2), 0);
    const before = await everything();
    await store().addCards(many(2), 0);
    expect(await everything()).toEqual(before);
  });

  it("adds the same cards only once", async () => {
    await store().addCards(many(2));
    const before = await everything();
    expect(await store().addCards(many(2))).toBe(await store().token());
    expect(await everything()).toEqual(before);
  });

  it("adds nothing on a repeat, even when one of the cards was deleted since", async () => {
    await store().addCards(many(2));
    await store().deleteCard("new-0", many(2)[0]);
    await store().addCards(many(2));
    expect(await list()).toEqual(many(2).slice(1));
  });

  it("refuses to pass the most cards the board keeps, writing nothing", async () => {
    await store().addCard(card());
    const before = await everything();
    await expect(store().addCards(many(5_000))).rejects.toThrow(InvalidCsvError);
    expect(await everything()).toEqual(before);
  });

  it.each([
    ["from a newer version", "UPDATE meta SET data_version = 99", NewerDataError],
    ["without the meta row", "DELETE FROM meta", UnreadableDataError],
  ])("is refused for data %s, writing nothing", async (_, breakIt, error) => {
    await sql(breakIt);
    const before = await everything();
    await expect(store().addCards(many(2))).rejects.toThrow(error);
    expect(await everything()).toEqual(before);
  });
});

describe("status history", () => {
  const T1 = "2026-12-01T09:00:00.000Z";
  const T2 = "2026-12-02T10:30:00.000Z";
  const T3 = "2026-12-03T11:45:00.000Z";
  const at = (time: string) => test.setTime(time);

  it("starts with the status a card is added in, at the store's time", async () => {
    at(T2);
    await store().addCard(card({ status: "Applied" }));
    expect(await histories()).toEqual({ "1": [{ status: "Applied", at: T2 }] });
  });

  it("adds an entry for each move to another status, in order", async () => {
    at(T1);
    await store().addCard(card());
    at(T2);
    await store().moveCard("1", "Applied", "Saved");
    at(T3);
    await store().moveCard("1", "Interview", "Applied");
    expect(await histories()).toEqual({
      "1": [
        { status: "Saved", at: T1 },
        { status: "Applied", at: T2 },
        { status: "Interview", at: T3 },
      ],
    });
  });

  it("adds nothing for edits or a move to the same status", async () => {
    await store().addCard(card());
    at(T2);
    await store().updateCard("1", { role: "Lead", followUpDate: "2026-06-14" }, card());
    await store().moveCard("1", "Saved", "Saved");
    expect(await histories()).toEqual({ "1": [{ status: "Saved", at: T1 }] });
  });

  it("records nothing for a refused move", async () => {
    await store().addCard(card({ status: "Offer" }));
    const before = await everything();
    await expect(store().moveCard("1", "Interview", "Saved")).rejects.toThrow(
      CardChangedError,
    );
    await expect(store().moveCard("2", "Interview", "Saved")).rejects.toThrow(
      CardNotFoundError,
    );
    await sql("UPDATE meta SET data_version = 99");
    await expect(store().moveCard("1", "Interview", "Offer")).rejects.toThrow(
      NewerDataError,
    );
    await sql(`UPDATE meta SET data_version = ${DATABASE_VERSION}`);
    expect((await everything()).cards).toEqual(before.cards);
  });

  it("records one entry when two views move the same card at once", async () => {
    await store().addCard(card());
    at(T2);
    const results = await Promise.allSettled([
      store().moveCard("1", "Applied", "Saved"),
      store().moveCard("1", "Offer", "Saved"),
    ]);
    expect(results.filter((r) => r.status === "rejected")).toEqual([
      { status: "rejected", reason: expect.any(CardChangedError) },
    ]);
    const [card1] = (await store().readBoard()).cards;
    expect(card1.history).toEqual([
      { status: "Saved", at: T1 },
      { status: card1.status, at: T2 },
    ]);
  });

  it("keeps the history through an edit made after a move elsewhere", async () => {
    await store().addCard(card());
    at(T2);
    await store().moveCard("1", "Offer", "Saved");
    await store().updateCard("1", { notes: "call" }, card());
    expect(await histories()).toEqual({
      "1": [
        { status: "Saved", at: T1 },
        { status: "Offer", at: T2 },
      ],
    });
  });

  it("starts empty for a card saved before the history, which gains entries on its next move", async () => {
    // As the card table held it before the history column was added.
    await sql(
      "INSERT INTO cards (id, company, role, link, notes, status, follow_up_date, position) VALUES ('1', 'Acme', 'Engineer', 'https://example.com/job', '', 'Saved', NULL, 1)",
    );
    expect(await histories()).toEqual({ "1": [] });
    at(T2);
    await store().moveCard("1", "Applied", "Saved");
    expect(await histories()).toEqual({ "1": [{ status: "Applied", at: T2 }] });
  });

  it("goes with a deleted card: the same id added again starts afresh", async () => {
    await store().addCard(card());
    await store().moveCard("1", "Offer", "Saved");
    await store().deleteCard("1", card({ status: "Offer" }));
    at(T2);
    await store().addCard(card());
    expect(await histories()).toEqual({ "1": [{ status: "Saved", at: T2 }] });
  });

  it("is kept by a backup and restored as it was", async () => {
    await store().addCard(card());
    at(T2);
    await store().moveCard("1", "Offer", "Saved");
    const { text } = await store().exportBackup();
    expect(JSON.parse(text).cards[0].history).toEqual([
      { status: "Saved", at: T1 },
      { status: "Offer", at: T2 },
    ]);

    at(T3);
    await store().moveCard("1", "Rejected", "Offer");
    const plan = await store().planRestore(text);
    await store().applyRestore(plan.text, plan.snapshot);
    expect(await histories()).toEqual({
      "1": [
        { status: "Saved", at: T1 },
        { status: "Offer", at: T2 },
      ],
    });
  });

  it("restores a version 2 backup with empty histories", async () => {
    const plan = await store().planRestore(
      backupOf([card({ status: "Offer" }), card({ id: "2" })], 2),
    );
    expect(plan.cards.map((c) => c.history)).toEqual([[], []]);
    await store().applyRestore(plan.text, plan.snapshot);
    expect(await histories()).toEqual({ "1": [], "2": [] });
  });

  it("refuses a backup with an invalid history, and changes nothing", async () => {
    await store().addCard(card({ id: "kept" }));
    const before = await everything();
    for (const history of [
      "Saved",
      [{ status: "Ghosted", at: T1 }],
      [{ status: "Saved" }],
      [{ status: "Saved", at: "yesterday" }],
    ]) {
      const text = backupOf([{ ...card(), history }], CURRENT_VERSION);
      await expect(store().planRestore(text)).rejects.toThrow(InvalidBackupError);
    }
    expect(await everything()).toEqual(before);
  });

  it("starts empty for cards imported from a browser", async () => {
    await store().importCards([card(), card({ id: "2", status: "Offer" })]);
    expect(await histories()).toEqual({ "1": [], "2": [] });
  });

  it("starts with the import time for cards added from a CSV file", async () => {
    at(T3);
    await store().addCards([card({ id: "a" }), card({ id: "b", status: "Offer" })]);
    expect(await histories()).toEqual({
      a: [{ status: "Saved", at: T3 }],
      b: [{ status: "Offer", at: T3 }],
    });
  });

  it("makes a card unreadable when its stored history cannot be read, and keeps it", async () => {
    await store().addCard(card());
    await store().addCard(card({ id: "2" }));
    await sql("UPDATE cards SET history = 'not json' WHERE id = '1'");
    await sql("UPDATE cards SET history = '{}' WHERE id = '2'");
    expect(await store().readBoard()).toMatchObject({ cards: [], unreadable: 2 });
    const before = await everything();
    await expect(store().moveCard("1", "Offer", "Saved")).rejects.toThrow(CardNotFoundError);
    await expect(store().moveCard("2", "Offer", "Saved")).rejects.toThrow(CardNotFoundError);
    expect(await everything()).toEqual(before);
    const backup = await store().exportBackup();
    expect(backup).toMatchObject({ readable: true, unrestorable: 2 });
    expect(JSON.parse(backup.text).cards[0].history).toBe("not json");
  });
});

describe("versions before the history, on the same database", () => {
  it("leave the data version at 2, so they keep reading and writing", async () => {
    expect(DATABASE_VERSION).toBe(2);
    expect((await sql("SELECT data_version FROM meta")).rows[0].data_version).toBe(2);
  });

  it("move a card without an entry; this version shows it and appends on the next move", async () => {
    await store().addCard(card());
    // What a version before the history runs for a move.
    await sql("UPDATE cards SET status = 'Offer' WHERE id = '1' AND status = 'Saved'");
    const [shown] = (await store().readBoard()).cards;
    expect(shown.status).toBe("Offer");
    expect(shown.history).toEqual([{ status: "Saved", at: TEST_TIME }]);
    test.setTime("2026-12-05T09:00:00.000Z");
    await store().moveCard("1", "Rejected", "Offer");
    expect(await histories()).toEqual({
      "1": [
        { status: "Saved", at: TEST_TIME },
        { status: "Rejected", at: "2026-12-05T09:00:00.000Z" },
      ],
    });
  });

  it("empty the history with a restore, as they insert rows without it", async () => {
    await store().addCard(card());
    // What a version before the history runs for a restore.
    await sql("DELETE FROM cards");
    await sql(
      "INSERT INTO cards (id, company, role, link, notes, status, follow_up_date, position) VALUES ('1', 'Acme', 'Engineer', 'https://example.com/job', '', 'Saved', NULL, 1)",
    );
    expect(await histories()).toEqual({ "1": [] });
  });
});

describe("history a restore would lose", () => {
  it("counts the cards whose recorded entries the file does not have", async () => {
    await store().addCard(card());
    await store().addCard(card({ id: "2" }));
    const now = (await store().exportBackup()).text;
    expect((await store().planRestore(now)).current?.historyLost).toBe(0);

    test.setTime("2026-12-05T09:00:00.000Z");
    await store().moveCard("1", "Offer", "Saved");
    // The earlier file lacks card 1's newest entry.
    expect((await store().planRestore(now)).current?.historyLost).toBe(1);
    // An older format has no history at all.
    expect(
      (await store().planRestore(backupOf([card(), card({ id: "2" })], 2))).current
        ?.historyLost,
    ).toBe(2);
    // A card the file does not have loses its history too.
    expect((await store().planRestore(backupOf([], 2))).current?.historyLost).toBe(2);
    // Cards without history lose nothing.
    await sql("UPDATE cards SET history = '[]'");
    expect((await store().planRestore(backupOf([], 2))).current?.historyLost).toBe(0);
  });
});

describe("history size", () => {
  // A history of `count` entries, alternating Saved and Applied, one minute
  // apart.
  const longHistory = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      status: i % 2 === 0 ? ("Saved" as const) : ("Applied" as const),
      at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    }));

  it(`keeps the latest ${MAX_HISTORY} entries of a card, dropping the oldest`, async () => {
    await store().addCard(card());
    await sql(`UPDATE cards SET history = '${JSON.stringify(longHistory(MAX_HISTORY))}'`);
    await sql("UPDATE cards SET status = 'Applied'");
    test.setTime("2026-12-05T09:00:00.000Z");
    await store().moveCard("1", "Offer", "Applied");
    const history = (await histories())["1"];
    expect(history).toHaveLength(MAX_HISTORY);
    expect(history[0]).toEqual(longHistory(MAX_HISTORY)[1]);
    expect(history.at(-1)).toEqual({ status: "Offer", at: "2026-12-05T09:00:00.000Z" });
  });

  // Many cards, each with the longest history kept.
  async function boardOf(cards: number) {
    const history = JSON.stringify(longHistory(MAX_HISTORY));
    for (let i = 0; i < cards; i++) {
      await sql(
        `INSERT INTO cards VALUES ('${i}', 'Company ${i}', 'Engineer', '', '', 'Applied', NULL, ${i}, '${history}')`,
      );
    }
  }

  it("restores a board whose cards all have the longest history", async () => {
    await boardOf(150);
    const backup = await store().exportBackup();
    expect(backup).toMatchObject({ readable: true, tooLarge: false });
    expect(backupSizeProblem(backup.text)).toBeNull();
    const before = await store().readBoard();

    await sql("DELETE FROM cards");
    const plan = await store().planRestore(backup.text);
    await store().applyRestore(plan.text, plan.snapshot);
    expect((await store().readBoard()).cards).toEqual(before.cards);
  });

  it("says when a backup is too large to restore, and refuses to restore it", async () => {
    await boardOf(250);
    const backup = await store().exportBackup();
    expect(backup).toMatchObject({ readable: true, tooLarge: true });
    expect(new TextEncoder().encode(JSON.stringify(backup.text)).length).toBeGreaterThan(
      MAX_BACKUP_BYTES,
    );
    await expect(store().planRestore(backup.text)).rejects.toThrow(InvalidBackupError);
  });
});
