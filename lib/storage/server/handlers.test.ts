// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "@/test/test-database";
import type { Card } from "../types";
import { cardHandlers, LIMITS } from "./handlers";

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
  ...overrides,
});

let test: TestDatabase;
let handlers: ReturnType<typeof cardHandlers>;
beforeEach(async () => {
  test = await createTestDatabase();
  handlers = cardHandlers(async () => test.store);
});
afterEach(() => {
  test.close();
  vi.restoreAllMocks();
});

const rows = async () =>
  (await test.client.execute("SELECT * FROM cards ORDER BY position")).rows;
const invalid = { ok: false, error: "invalid-input" };

describe("addCard", () => {
  it("stores a valid card, trimmed as the form trims it", async () => {
    expect(await handlers.addCard(card({ company: " Acme " }))).toMatchObject({ ok: true });
    expect(await handlers.readBoard()).toMatchObject({
      ok: true,
      value: { cards: [card()] },
    });
  });

  it.each([
    ["not an object", "Acme"],
    ["no id", { ...card(), id: undefined }],
    ["an empty company", card({ company: "  " })],
    ["a bad link", card({ link: "javascript:alert(1)" })],
    ["a bad date", card({ followUpDate: "2026-02-30x" })],
    ["an unknown status", { ...card(), status: "Ghosted" }],
    ["an extra field", { ...card(), admin: true }],
    ["a number for a field", { ...card(), notes: 5 }],
    ["a company that is too long", card({ company: "x".repeat(LIMITS.company + 1) })],
    ["notes that are too long", card({ notes: "x".repeat(LIMITS.notes + 1) })],
    ["an id that is too long", card({ id: "x".repeat(LIMITS.id + 1) })],
  ])("refuses %s and stores nothing", async (_, input) => {
    expect(await handlers.addCard(input)).toEqual(invalid);
    expect(await rows()).toEqual([]);
  });
});

describe("updateCard", () => {
  beforeEach(async () => {
    await handlers.addCard(card({ followUpDate: "2026-06-14" }));
  });

  it("changes the given fields and clears a date with null", async () => {
    expect(
      await handlers.updateCard("1", { role: "Lead", followUpDate: null }, card({ followUpDate: "2026-06-14" })),
    ).toMatchObject({ ok: true });
    expect((await handlers.readBoard())).toMatchObject({
      value: { cards: [card({ role: "Lead" })] },
    });
  });

  it.each([
    ["an id that is not text", [1, { role: "x" }, card()]],
    ["edits that change the status", ["1", { status: "Offer" }, card()]],
    ["edits that change the id", ["1", { id: "2" }, card()]],
    ["an empty role", ["1", { role: "" }, card()]],
    ["a base that is not a card", ["1", { role: "x" }, { id: "1" }]],
    ["notes over the limit", ["1", { notes: "x".repeat(LIMITS.notes + 1) }, card()]],
    ["a company over the limit", ["1", { company: "x".repeat(LIMITS.company + 1) }, card()]],
  ])("refuses %s and changes nothing", async (_, args) => {
    const before = await rows();
    const [cardId, edits, base] = args as [unknown, unknown, unknown];
    expect(await handlers.updateCard(cardId, edits, base)).toEqual(invalid);
    expect(await rows()).toEqual(before);
  });

  it("shortens a stored card that is over a limit, sent back as shown", async () => {
    const long = "x".repeat(LIMITS.notes + 1);
    await test.client.execute({ sql: "UPDATE cards SET notes = ?", args: [long] });
    const shown = card({ followUpDate: "2026-06-14", notes: long });
    expect(await handlers.updateCard("1", { notes: "short" }, shown)).toMatchObject({ ok: true });
    expect(await rows()).toEqual([expect.objectContaining({ notes: "short" })]);
  });

  it("reports a change made elsewhere as a code", async () => {
    expect(await handlers.updateCard("1", { role: "Lead" }, card({ role: "Other" }))).toEqual({
      ok: false,
      error: "changed",
    });
  });
});

describe("moveCard and deleteCard", () => {
  beforeEach(async () => {
    await handlers.addCard(card());
  });

  it("refuse a status that does not exist", async () => {
    expect(await handlers.moveCard("1", "Ghosted", "Saved")).toEqual(invalid);
    expect(await handlers.moveCard("1", "Offer", "Ghosted")).toEqual(invalid);
    expect(await handlers.deleteCard("1", "Acme")).toEqual(invalid);
    expect(await rows()).toHaveLength(1);
  });

  it("report a missing card as a code", async () => {
    expect(await handlers.moveCard("2", "Offer", "Saved")).toEqual({
      ok: false,
      error: "not-found",
    });
  });
});

describe("restore", () => {
  const backupOf = (cards: unknown[]) =>
    JSON.stringify({ app: "job-tracker", version: 2, cards });

  it("plans and applies a valid backup", async () => {
    const planned = await handlers.planRestore(backupOf([card({ id: "9" })]));
    if (!planned.ok) throw new Error("not planned");
    expect(
      await handlers.applyRestore(planned.value.text, planned.value.snapshot),
    ).toMatchObject({ ok: true });
    expect(await rows()).toEqual([expect.objectContaining({ id: "9" })]);
  });

  it("gives the user's reason for an invalid file", async () => {
    expect(await handlers.planRestore("{not json")).toEqual({
      ok: false,
      error: "invalid-backup",
      message: expect.stringContaining("not valid JSON"),
    });
  });

  it.each([
    ["too many cards", Array.from({ length: LIMITS.cards + 1 }, (_, i) => card({ id: String(i) }))],
    ["a field that is too long", [card({ notes: "x".repeat(LIMITS.notes + 1) })]],
  ])("refuses a file with %s, and changes nothing", async (_, cards) => {
    await handlers.addCard(card({ id: "kept" }));
    const before = await rows();
    expect(await handlers.planRestore(backupOf(cards))).toMatchObject({
      ok: false,
      error: "invalid-backup",
    });
    expect(await handlers.applyRestore(backupOf(cards), "x")).toMatchObject({
      ok: false,
      error: "invalid-backup",
    });
    expect(await rows()).toEqual(before);
  });

  it("says which card and field is too long", async () => {
    const text = backupOf([
      card(),
      card({ id: "2", company: "Globex", role: "Designer", notes: "x".repeat(LIMITS.notes + 1) }),
    ]);
    const expected = {
      ok: false,
      error: "invalid-backup",
      message:
        "Card 2 in the file (Globex, Designer) has notes longer than 20,000 characters, the most this app keeps. Shorten them in the file, then restore it again.",
    };
    expect(await handlers.planRestore(text)).toEqual(expected);
    expect(await handlers.applyRestore(text, "x")).toEqual(expected);
  });

  it("refuses input that is not text", async () => {
    expect(await handlers.planRestore({ cards: [] })).toEqual(invalid);
    expect(await handlers.applyRestore(backupOf([]), 5)).toEqual(invalid);
  });
});

describe("importCards", () => {
  it("copies valid cards", async () => {
    expect(await handlers.importCards([card(), card({ id: "2" })])).toMatchObject({ ok: true });
    expect(await rows()).toHaveLength(2);
  });

  it.each([
    ["not a list", card()],
    ["two cards with one id", [card(), card()]],
    ["an invalid card", [{ id: "1" }]],
  ])("refuses %s", async (_, cards) => {
    expect(await handlers.importCards(cards)).toEqual(invalid);
    expect(await rows()).toEqual([]);
  });
});

describe("CSV import", () => {
  const HEADER = "Company,Role,Status,Link,Notes,Follow-up date";
  const file = `${HEADER}\r\nAcme,Engineer,Saved,,,\r\nGlobex,Designer,Offer,,,2026-06-14\r\n`;
  const importId = "3f0c6a52-8d0e-4a3b-9c1d-2b7e5f9a1c04";
  const acme = { company: "Acme", role: "Engineer", link: "", notes: "", status: "Saved" };
  const globex = {
    company: "Globex",
    role: "Designer",
    link: "",
    notes: "",
    status: "Offer",
    followUpDate: "2026-06-14",
  };

  it("says what a file would add, and writes nothing", async () => {
    await handlers.addCard(card());
    const before = await rows();
    expect(await handlers.planCsvImport(file)).toEqual({
      ok: true,
      value: { cards: [acme, globex], duplicates: 1 },
    });
    expect(await rows()).toEqual(before);
  });

  it("adds the rows with new ids, keeping the stored cards", async () => {
    await handlers.addCard(card());
    expect(await handlers.importCsv(file, importId, 1)).toMatchObject({ ok: true });
    expect(await handlers.readBoard()).toMatchObject({
      ok: true,
      value: {
        cards: [
          card(),
          { ...acme, id: `${importId}-1` },
          { ...globex, id: `${importId}-2` },
        ],
      },
    });
  });

  it("checks the file again when it is applied, and says what is wrong", async () => {
    const bad = `${HEADER}\r\nAcme,Engineer,Saved,,,\r\n,Designer,Offer,,,\r\n`;
    const expected = {
      ok: false,
      error: "invalid-csv",
      message: "Row 3, column Company: Company is required.",
    };
    expect(await handlers.planCsvImport(bad)).toEqual(expected);
    expect(await handlers.importCsv(bad, importId, 0)).toEqual(expected);
    expect(await rows()).toEqual([]);
  });

  it("adds nothing when the matches are not the number confirmed", async () => {
    await handlers.addCard(card());
    const before = await rows();
    expect(await handlers.importCsv(file, importId, 0)).toEqual({
      ok: false,
      error: "data-changed",
    });
    expect(await rows()).toEqual(before);
  });

  it("refuses input that is not text, an id that is not a UUID, and a bad count", async () => {
    expect(await handlers.planCsvImport([file])).toEqual(invalid);
    expect(await handlers.importCsv(5, importId, 0)).toEqual(invalid);
    expect(await handlers.importCsv(file, "1", 0)).toEqual(invalid);
    expect(await handlers.importCsv(file, undefined, 0)).toEqual(invalid);
    for (const count of [undefined, -1, 0.5, "0"]) {
      expect(await handlers.importCsv(file, importId, count)).toEqual(invalid);
    }
    expect(await rows()).toEqual([]);
  });
});

describe("unexpected failures", () => {
  it("are logged on the server and reach the client as a code only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = cardHandlers(async () => {
      throw new Error("secret detail");
    });
    const result = await failing.readBoard();
    expect(result).toEqual({ ok: false, error: "failed" });
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(log).toHaveBeenCalled();
  });
});
