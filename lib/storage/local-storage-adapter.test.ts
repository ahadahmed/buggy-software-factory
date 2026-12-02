import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CURRENT_VERSION,
  LocalStorageCardStore,
  STORAGE_KEY,
  migrate,
} from "./local-storage-adapter";
import {
  CardNotFoundError,
  DataChangedError,
  InvalidBackupError,
  UnreadableDataError,
} from "./errors";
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

describe("backup and restore", () => {
  const store = () => new LocalStorageCardStore(window.localStorage);
  const raw = () => window.localStorage.getItem(STORAGE_KEY);
  const stored = (cards: unknown[]) =>
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: CURRENT_VERSION, cards }),
    );
  const backupOf = (cards: unknown[]) =>
    JSON.stringify({ version: CURRENT_VERSION, cards });

  beforeEach(() => window.localStorage.clear());

  it("exports every stored entry, including ones it cannot show", async () => {
    const bad = { id: "bad" };
    stored([card(), bad]);
    const backup = await store().exportBackup();
    expect(backup.readable).toBe(true);
    expect(JSON.parse(backup.text)).toMatchObject({
      version: CURRENT_VERSION,
      cards: [card(), bad],
    });
  });

  it.each([
    ["an invalid entry", [card(), { id: "bad" }], 1],
    ["two entries with one id", [card(), card({ company: "Globex" })], 1],
    ["only cards", [card(), card({ id: "2" })], 0],
  ])("counts what a restore would refuse in a backup with %s", async (_, entries, count) => {
    stored(entries);
    expect(await store().exportBackup()).toMatchObject({
      readable: true,
      unrestorable: count,
    });
  });

  it("exports an empty board when nothing is stored", async () => {
    const backup = await store().exportBackup();
    expect(JSON.parse(backup.text).cards).toEqual([]);
  });

  it.each([
    ["text that is not JSON", "{not json"],
    ["data with no card list", '{"version":2}'],
    ["data from a newer version", '{"version":99,"cards":[1]}'],
  ])("exports %s exactly as stored, and changes nothing", async (_, text) => {
    window.localStorage.setItem(STORAGE_KEY, text);
    expect(await store().exportBackup()).toEqual({ readable: false, text });
    expect(raw()).toBe(text);
  });

  it("restores a backup to the same cards in an empty browser", async () => {
    const cards = [
      card(),
      card({ id: "2", status: "Offer", followUpDate: "2026-06-14" }),
    ];
    for (const c of cards) await store().saveCard(c);
    const { text } = await store().exportBackup();
    window.localStorage.clear();

    const plan = await store().planRestore(text);
    expect(plan.cards).toEqual(cards);
    expect(plan.current).toEqual({ cards: 0, unreadable: 0 });
    expect(raw()).toBeNull();

    await store().applyRestore(plan);
    expect(await store().listCards()).toEqual(cards);
  });

  it("says what a restore would replace, and writes nothing", async () => {
    stored([card(), card({ id: "2" }), { id: "bad" }]);
    const before = raw();
    const plan = await store().planRestore(backupOf([card({ id: "9" })]));
    expect(plan.current).toEqual({ cards: 2, unreadable: 1 });
    expect(plan.newer).toBe(false);
    expect(plan.cards).toEqual([card({ id: "9" })]);
    expect(raw()).toBe(before);
  });

  it("replaces every stored entry on restore", async () => {
    stored([card(), { id: "bad" }]);
    await store().applyRestore(
      await store().planRestore(backupOf([card({ id: "9" })])),
    );
    expect(JSON.parse(raw()!)).toEqual({
      version: CURRENT_VERSION,
      cards: [card({ id: "9" })],
    });
  });

  it.each([
    ["text that is not JSON", "{not json"],
    ["a cut-off file", backupOf([card(), card({ id: "2" })]).slice(0, 50)],
    ["a newer version", JSON.stringify({ version: 99, cards: [card()] })],
    ["one invalid card", backupOf([card(), { ...card({ id: "2" }), status: "x" }])],
    ["two cards with one id", backupOf([card(), card()])],
  ])("refuses to plan a restore from %s, and changes nothing", async (_, text) => {
    stored([card({ id: "kept" })]);
    const before = raw();
    await expect(store().planRestore(text)).rejects.toThrow(InvalidBackupError);
    expect(raw()).toBe(before);
  });

  it("checks the file again when applying, and changes nothing if it fails", async () => {
    stored([card({ id: "kept" })]);
    const before = raw();
    const plan = await store().planRestore(backupOf([card()]));
    await expect(
      store().applyRestore({ ...plan, text: "{not json" }),
    ).rejects.toThrow(InvalidBackupError);
    expect(raw()).toBe(before);
  });

  it("refuses to apply when the stored data changed after planning", async () => {
    stored([card({ id: "kept" })]);
    const plan = await store().planRestore(backupOf([card()]));
    await store().saveCard(card({ id: "added elsewhere" }));
    const changed = raw();
    await expect(store().applyRestore(plan)).rejects.toThrow(DataChangedError);
    expect(raw()).toBe(changed);
  });

  it.each([
    ["text that is not JSON", "{not json", false],
    ["data from a newer version", '{"version":99,"cards":[]}', true],
  ])("replaces stored %s only through a plan", async (_, text, newer) => {
    window.localStorage.setItem(STORAGE_KEY, text);
    const plan = await store().planRestore(backupOf([card()]));
    expect(plan.current).toBeNull();
    expect(plan.newer).toBe(newer);
    expect(raw()).toBe(text);
    await store().applyRestore(plan);
    expect(await store().listCards()).toEqual([card()]);
  });

  it("resets unreadable data to an empty board", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    const plan = await store().planReset();
    expect(plan.cards).toEqual([]);
    expect(plan.current).toBeNull();
    expect(raw()).toBe("{not json");
    await store().applyRestore(plan);
    expect(await store().listCards()).toEqual([]);
    expect(await store().countUnreadableCards()).toBe(0);
  });

  it("keeps the stored data when the write fails", async () => {
    stored([card({ id: "kept" })]);
    const before = raw();
    const plan = await store().planRestore(backupOf([card()]));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await expect(store().applyRestore(plan)).rejects.toThrow("full");
    vi.restoreAllMocks();
    expect(raw()).toBe(before);
  });
});
