import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IMPORTED_KEY,
  STORAGE_KEY,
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
    expect(readBrowserCards()).toEqual({ readable: true, cards: [card()], unreadable: 0 });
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
    expect(readBrowserCards()).toEqual({ readable: true, cards: [card()], unreadable: 1 });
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
    expect(readBrowserCards()).toEqual({ readable: false });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(text);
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

  it("treats storage it cannot reach as none", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(readBrowserCards()).toBeNull();
  });
});

describe("migrate", () => {
  it("upgrades a bare array to the current version", () => {
    expect(migrate([card()])).toEqual({ version: CURRENT_VERSION, cards: [card()] });
  });

  it("returns null for a value with no card list", () => {
    expect(migrate({ version: 1 })).toBeNull();
    expect(migrate("text")).toBeNull();
  });
});
