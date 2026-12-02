import { beforeEach, describe, expect, it } from "vitest";
import {
  CURRENT_VERSION,
  LocalStorageCardStore,
  STORAGE_KEY,
  migrate,
} from "./local-storage-adapter";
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

describe("LocalStorageCardStore", () => {
  let store: LocalStorageCardStore;

  beforeEach(() => {
    window.localStorage.clear();
    store = new LocalStorageCardStore(window.localStorage);
  });

  it("returns no cards when nothing is stored", async () => {
    expect(await store.listCards()).toEqual([]);
  });

  it("saves a card and lists it", async () => {
    await store.saveCard(card());
    expect(await store.listCards()).toEqual([card()]);
  });

  it("replaces a card that has the same id", async () => {
    await store.saveCard(card());
    await store.saveCard(card({ company: "Globex" }));
    const cards = await store.listCards();
    expect(cards).toHaveLength(1);
    expect(cards[0].company).toBe("Globex");
  });

  it("gets a card by id, or undefined when missing", async () => {
    await store.saveCard(card());
    expect(await store.getCard("1")).toEqual(card());
    expect(await store.getCard("missing")).toBeUndefined();
  });

  it("moves a card to another status", async () => {
    await store.saveCard(card());
    await store.moveCard("1", "Interview");
    expect((await store.getCard("1"))?.status).toBe("Interview");
  });

  it("throws when moving a card that does not exist", async () => {
    await expect(store.moveCard("missing", "Offer")).rejects.toThrow(
      "No card with id missing",
    );
  });

  it("deletes a card", async () => {
    await store.saveCard(card());
    await store.deleteCard("1");
    expect(await store.listCards()).toEqual([]);
  });

  it("writes the versioned shape to storage", async () => {
    await store.saveCard(card());
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "");
    expect(raw).toEqual({ version: CURRENT_VERSION, cards: [card()] });
  });

  it("loads data stored without a version as version 0", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([card()]));
    expect(await store.listCards()).toEqual([card()]);
  });

  it("loads an object with cards but no version", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ cards: [card()] }),
    );
    expect(await store.listCards()).toEqual([card()]);
  });

  it("loads version 1 data, which has no follow-up date", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, cards: [card()] }),
    );
    expect(await store.listCards()).toEqual([card()]);
    expect(migrate({ version: 1, cards: [card()] })?.version).toBe(2);
  });

  it("keeps a follow-up date", async () => {
    await store.saveCard(card({ followUpDate: "2026-06-14" }));
    expect((await store.getCard("1"))?.followUpDate).toBe("2026-06-14");
  });

  it("shows an empty board for corrupt JSON", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    expect(await store.listCards()).toEqual([]);
  });

  it("refuses to load data from a newer version", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: CURRENT_VERSION + 1, cards: [] }),
    );
    await expect(store.listCards()).rejects.toThrow("newer than supported");
  });
});

describe("migrate", () => {
  it("upgrades a bare array to the current version", () => {
    expect(migrate([card()])).toEqual({
      version: CURRENT_VERSION,
      cards: [card()],
    });
  });

  it("returns null for a value with no card list", () => {
    expect(migrate({ version: 1 })).toBeNull();
    expect(migrate("text")).toBeNull();
  });
});
