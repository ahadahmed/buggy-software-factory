import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CURRENT_VERSION,
  LocalStorageCardStore,
  STORAGE_KEY,
  migrate,
} from "./local-storage-adapter";
import { CardNotFoundError, UnreadableDataError } from "./errors";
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

  it("finds a card by id, or none when missing", async () => {
    await store.saveCard(card());
    expect((await store.listCards()).find((c) => c.id === "1")).toEqual(card());
    expect((await store.listCards()).find((c) => c.id === "missing")).toBeUndefined();
  });

  it("moves a card to another status", async () => {
    await store.saveCard(card());
    await store.moveCard("1", "Interview");
    expect(((await store.listCards()).find((c) => c.id === "1"))?.status).toBe("Interview");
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
    expect(((await store.listCards()).find((c) => c.id === "1"))?.followUpDate).toBe("2026-06-14");
  });

  it.each([
    ["{not json"],
    [""],
    ["null"],
    ['"text"'],
    ["5"],
    ['{"version":1}'],
    ['{"version":2,"cards":"x"}'],
    ['{"version":1.5,"cards":[]}'],
    ['{"version":2.5,"cards":[]}'],
    ['{"version":-1,"cards":[]}'],
    ['{"version":"2","cards":[]}'],
    ['{"version":null,"cards":[]}'],
  ])("refuses to read or overwrite stored text %j", async (text) => {
    window.localStorage.setItem(STORAGE_KEY, text);
    for (const call of [
      () => store.listCards(),
      () => store.countUnreadableCards(),
      () => store.saveCard(card()),
      () => store.moveCard("1", "Offer"),
      () => store.deleteCard("1"),
      () => store.updateCard("1", { role: "Lead" }),
    ]) {
      await expect(call()).rejects.toThrow(UnreadableDataError);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(text);
  });

  it.each([
    ["an unknown status", { ...card({ id: "bad" }), status: "Ghosted" }],
    ["no id", { ...card(), id: undefined }],
    ["a number as company", { ...card({ id: "bad" }), company: 5 }],
    ["no notes", { ...card({ id: "bad" }), notes: undefined }],
    ["a null follow-up date", { ...card({ id: "bad" }), followUpDate: null }],
    ["null instead of a card", null],
    ["text instead of a card", "card"],
  ])("hides but keeps an entry with %s", async (_, bad) => {
    // As it reads back from storage.
    const stored = JSON.parse(JSON.stringify(bad));
    const good = card({ id: "good" });
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, cards: [stored, good] }),
    );
    expect(await store.listCards()).toEqual([good]);
    expect(await store.countUnreadableCards()).toBe(1);

    const added = card({ id: "new" });
    await store.saveCard(added);
    await store.moveCard("good", "Offer");
    await store.deleteCard("new");
    await store.deleteCard("bad");

    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "");
    expect(raw.cards).toEqual([stored, { ...good, status: "Offer" }]);
  });

  it("keeps fields it does not know about", async () => {
    const extra = { ...card(), salary: "100" };
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, cards: [extra] }),
    );
    await store.moveCard("1", "Offer");
    expect((await store.listCards()).find((c) => c.id === "1")).toEqual({ ...extra, status: "Offer" });
  });

  it.each([0, 1, 2])("loads version %i data", async (version) => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version, cards: [card()] }),
    );
    expect(await store.listCards()).toEqual([card()]);
    expect(await store.countUnreadableCards()).toBe(0);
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

describe("cards that share an id", () => {
  it("shows the first, counts the rest and keeps them through changes", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: CURRENT_VERSION,
        cards: [card(), card({ company: "Globex" })],
      }),
    );
    const store = new LocalStorageCardStore(window.localStorage);
    expect((await store.listCards()).map((c) => c.company)).toEqual(["Acme"]);
    expect(await store.countUnreadableCards()).toBe(1);
    await store.saveCard(card({ company: "Initech" }));
    await store.deleteCard("1");
    expect((await store.listCards()).map((c) => c.company)).toEqual(["Globex"]);
  });
});

describe("updateCard", () => {
  const store = () => new LocalStorageCardStore(window.localStorage);
  const raw = () => window.localStorage.getItem(STORAGE_KEY);

  beforeEach(() => window.localStorage.clear());

  it("changes only the given fields of the stored card", async () => {
    const stored = { ...card({ status: "Offer", notes: "call" }), salary: "1" };
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: CURRENT_VERSION, cards: [stored] }),
    );
    await store().updateCard("1", { role: "Lead" });
    expect((await store().listCards()).find((c) => c.id === "1")).toEqual({ ...stored, role: "Lead" });
  });

  it("removes a follow-up date that was cleared", async () => {
    await store().saveCard(card({ followUpDate: "2026-06-14" }));
    await store().updateCard("1", { followUpDate: undefined });
    expect((await store().listCards()).find((c) => c.id === "1")).toEqual(card());
  });

  it("does not create a card that is gone", async () => {
    await store().saveCard(card({ id: "2" }));
    const before = raw();
    await expect(store().updateCard("1", {})).rejects.toThrow(
      CardNotFoundError,
    );
    expect(raw()).toBe(before);
  });
});

describe("subscribe", () => {
  const fire = (init: StorageEventInit) =>
    window.dispatchEvent(new StorageEvent("storage", init));

  it("reports changes to the cards, including a clear, until stopped", () => {
    const listener = vi.fn();
    const stop = new LocalStorageCardStore(window.localStorage).subscribe(
      listener,
    );
    const storageArea = window.localStorage;

    fire({ key: STORAGE_KEY, storageArea });
    fire({ key: null, storageArea });
    expect(listener).toHaveBeenCalledTimes(2);

    fire({ key: "other", storageArea });
    fire({ key: STORAGE_KEY, storageArea: window.sessionStorage });
    fire({ key: null, storageArea: window.sessionStorage });
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    fire({ key: STORAGE_KEY, storageArea });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
