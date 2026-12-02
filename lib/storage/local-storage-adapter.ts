import type { CardStore } from "./card-store";
import { NewerDataError } from "./errors";
import type { Card, Status, StoredData } from "./types";

export const STORAGE_KEY = "job-tracker:cards";

// Current schema version. Bump it when the stored shape changes, and add a
// matching step to `migrations`.
export const CURRENT_VERSION = 2;

// migrations[v] turns data at version v into version v + 1.
// Version 0 is the unversioned shape: either a bare array of cards or an
// object with `cards` but no `version`.
const migrations: Array<(raw: unknown) => unknown> = [
  (raw) => {
    if (Array.isArray(raw)) return { version: 1, cards: raw };
    if (raw !== null && typeof raw === "object") {
      return { version: 1, cards: (raw as { cards?: unknown }).cards };
    }
    // Not a usable shape: leave it unchanged so `migrate` returns null.
    return raw;
  },
  // Version 2 added the optional followUpDate, so existing cards are unchanged.
  (raw) =>
    raw !== null && typeof raw === "object"
      ? { ...raw, version: 2 }
      : raw,
];

function emptyData(): StoredData {
  return { version: CURRENT_VERSION, cards: [] };
}

// Upgrades raw parsed data to the current version, one step at a time.
// Returns null when the value is not usable (wrong type or not JSON).
export function migrate(raw: unknown): StoredData | null {
  let version = 0;
  if (
    raw !== null &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    typeof (raw as { version?: unknown }).version === "number"
  ) {
    version = (raw as { version: number }).version;
  }

  if (version > CURRENT_VERSION) {
    throw new NewerDataError(
      `Stored data is version ${version}, newer than supported version ${CURRENT_VERSION}. Refusing to overwrite it.`,
    );
  }

  let data: unknown = raw;
  for (let v = version; v < CURRENT_VERSION; v++) {
    data = migrations[v](data);
  }

  const cards = (data as { cards?: unknown }).cards;
  if (!Array.isArray(cards)) return null;
  return { version: CURRENT_VERSION, cards: cards as Card[] };
}

export class LocalStorageCardStore implements CardStore {
  constructor(private readonly storage: Storage = window.localStorage) {}

  private read(): StoredData {
    const text = this.storage.getItem(STORAGE_KEY);
    if (text === null) return emptyData();

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      // Corrupt JSON: show an empty board. Nothing is written until the
      // next save, so the original text stays in storage until then.
      return emptyData();
    }

    return migrate(raw) ?? emptyData();
  }

  private write(data: StoredData): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  async listCards(): Promise<Card[]> {
    return this.read().cards;
  }

  async getCard(id: string): Promise<Card | undefined> {
    return this.read().cards.find((card) => card.id === id);
  }

  async saveCard(card: Card): Promise<void> {
    const data = this.read();
    const index = data.cards.findIndex((c) => c.id === card.id);
    if (index === -1) {
      data.cards.push(card);
    } else {
      data.cards[index] = card;
    }
    this.write(data);
  }

  async moveCard(id: string, status: Status): Promise<void> {
    const data = this.read();
    const card = data.cards.find((c) => c.id === id);
    if (!card) throw new Error(`No card with id ${id}`);
    card.status = status;
    this.write(data);
  }

  async deleteCard(id: string): Promise<void> {
    const data = this.read();
    data.cards = data.cards.filter((c) => c.id !== id);
    this.write(data);
  }
}
