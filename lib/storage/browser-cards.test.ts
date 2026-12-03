import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBackup } from "./backup";
import {
  HIDDEN_KEY,
  IMPORTED_KEY,
  STORAGE_KEY,
  hideBrowserCards,
  markBrowserCardsImported,
  readBrowserCards,
} from "./browser-cards";
import { CURRENT_VERSION, migrate } from "./stored-data";
import type { Card } from "./types";

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "https://example.com/job",
  notes: "",
  status: "Saved",
  ...overrides,
});

const store = (value: unknown) =>
  window.localStorage.setItem(
    STORAGE_KEY,
    typeof value === "string" ? value : JSON.stringify(value),
  );

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("readBrowserCards", () => {
  it("finds nothing when this browser kept no cards", () => {
    expect(readBrowserCards()).toBeNull();
    store({ version: 2, cards: [] });
    expect(readBrowserCards()).toBeNull();
  });

  it.each([
    ["without a version, as version 0", [card()]],
    ["an object with cards but no version", { cards: [card()] }],
    ["version 0", { version: 0, cards: [card()] }],
    ["version 1, which has no follow-up date", { version: 1, cards: [card()] }],
    ["version 2", { version: 2, cards: [card()] }],
  ])("reads data %s", (_, data) => {
    store(data);
    expect(readBrowserCards()).toEqual({
      readable: true,
      cards: [card()],
      unreadable: 0,
      download: expect.any(String),
    });
  });

  it("keeps a follow-up date and drops fields it does not store", () => {
    store({ version: 2, cards: [{ ...card({ followUpDate: "2026-06-14" }), salary: "1" }] });
    expect(readBrowserCards()).toMatchObject({
      cards: [card({ followUpDate: "2026-06-14" })],
    });
  });

  it.each([
    ["an unknown status", { ...card({ id: "bad" }), status: "Ghosted" }],
    ["no id", { ...card(), id: undefined }],
    ["a number as company", { ...card({ id: "bad" }), company: 5 }],
    ["a null follow-up date", { ...card({ id: "bad" }), followUpDate: null }],
    ["null instead of a card", null],
    ["a repeated id", card({ company: "Second" })],
  ])("counts but skips an entry with %s", (_, bad) => {
    store({ version: 2, cards: [card(), JSON.parse(JSON.stringify(bad))] });
    expect(readBrowserCards()).toEqual({
      readable: true,
      cards: [card()],
      unreadable: 1,
      download: expect.any(String),
    });
  });

  it.each([
    "{not json",
    "",
    "null",
    "5",
    '{"version":1}',
    '{"version":2,"cards":"x"}',
    '{"version":1.5,"cards":[]}',
    '{"version":"2","cards":[]}',
    `{"version":${CURRENT_VERSION + 1},"cards":[]}`,
  ])("says stored text %j cannot be read, and leaves it", (text) => {
    store(text);
    expect(readBrowserCards()).toEqual({ readable: false, download: text });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(text);
  });

  it("offers every stored entry as a backup file, none shortened or dropped", () => {
    const long = card({ id: "2", notes: "x".repeat(30_000) });
    const bad = { ...card({ id: "bad" }), status: "Ghosted" };
    store({ version: 1, cards: [card(), long, bad] });
    const found = readBrowserCards();
    expect(found?.download).toBeDefined();
    // Upgraded to the current version: cards from before the history have none.
    expect(JSON.parse(found!.download)).toEqual({
      app: "job-tracker",
      version: CURRENT_VERSION,
      cards: [card(), long, bad].map((entry) => ({ ...entry, history: [] })),
    });
  });

  it("offers a backup file that Restore backup reads when every entry is valid", () => {
    store([card(), card({ id: "2", status: "Offer" })]);
    expect(parseBackup(readBrowserCards()!.download).cards).toEqual([
      { ...card(), history: [] },
      { ...card({ id: "2", status: "Offer" }), history: [] },
    ]);
  });

  it("never writes the stored cards", () => {
    store({ version: 1, cards: [card()] });
    const before = window.localStorage.getItem(STORAGE_KEY);
    const write = vi.spyOn(Storage.prototype, "setItem");
    readBrowserCards();
    expect(write).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(before);
  });

  it("finds nothing once the cards were imported, and keeps them", () => {
    store({ version: 2, cards: [card()] });
    markBrowserCardsImported();
    expect(readBrowserCards()).toBeNull();
    expect(window.localStorage.getItem(IMPORTED_KEY)).not.toBeNull();
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!).cards).toEqual([card()]);
  });

  it("finds nothing once the offer was hidden, and keeps the cards", () => {
    store({ version: 2, cards: [card()] });
    const before = window.localStorage.getItem(STORAGE_KEY);
    hideBrowserCards();
    expect(readBrowserCards()).toBeNull();
    expect(window.localStorage.getItem(HIDDEN_KEY)).not.toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(before);
  });

  it("treats storage it cannot reach as none", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(readBrowserCards()).toBeNull();
  });
});

describe("migrate", () => {
  it("upgrades a bare array to the current version", () => {
    expect(migrate([card()])).toEqual({
      version: CURRENT_VERSION,
      cards: [{ ...card(), history: [] }],
    });
  });

  it("gives version 2 cards an empty history, replacing any value there", () => {
    const stray = { ...card({ id: "2" }), history: "x" };
    expect(migrate({ version: 2, cards: [card(), stray, null, 5] })).toEqual({
      version: CURRENT_VERSION,
      cards: [{ ...card(), history: [] }, { ...stray, history: [] }, null, 5],
    });
  });

  it("returns null for a value with no card list", () => {
    expect(migrate({ version: 1 })).toBeNull();
    expect(migrate("text")).toBeNull();
  });
});
