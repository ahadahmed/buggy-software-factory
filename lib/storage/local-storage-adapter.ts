import type { CardStore } from "./card-store";
import {
  CardNotFoundError,
  NewerDataError,
  UnreadableDataError,
} from "./errors";
import {
  STATUSES,
  type Card,
  type CardEdits,
  type Status,
  type StoredData,
} from "./types";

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

// Whether a stored entry is a card the app can show. It checks types only, not
// the form's rules, so that old cards are not hidden.
function isCard(value: unknown): value is Card {
  if (value === null || typeof value !== "object") return false;
  const card = value as Record<string, unknown>;
  return (
    ["id", "company", "role", "link", "notes"].every(
      (key) => typeof card[key] === "string",
    ) &&
    STATUSES.some((status) => status === card.status) &&
    (card.followUpDate === undefined || typeof card.followUpDate === "string")
  );
}

// The entries shown as cards: valid, and the first with their id. A repeated id
// would make a change to one card land on another.
function readable(entries: StoredData["cards"]): Card[] {
  const ids = new Set<string>();
  return entries.filter(isCard).filter((card) => {
    if (ids.has(card.id)) return false;
    ids.add(card.id);
    return true;
  });
}

function emptyData(): StoredData {
  return { version: CURRENT_VERSION, cards: [] };
}

// Upgrades raw parsed data to the current version, one step at a time.
// Returns null when the value is not usable: no card list, or a version that is
// not a whole number. The entries in the list are not checked here.
export function migrate(raw: unknown): StoredData | null {
  let version = 0;
  if (
    raw !== null &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    "version" in raw
  ) {
    const stored = raw.version;
    if (typeof stored !== "number" || !Number.isInteger(stored) || stored < 0) {
      return null;
    }
    version = stored;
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

  const cards = (data as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(cards)) return null;
  return { version: CURRENT_VERSION, cards };
}

export class LocalStorageCardStore implements CardStore {
  constructor(private readonly storage: Storage = window.localStorage) {}

  // Throws rather than return an empty board for data it cannot read, so that
  // no write can replace it. `cards` still holds the entries that are not
  // cards, so that writes keep them.
  private read(): StoredData {
    const text = this.storage.getItem(STORAGE_KEY);
    if (text === null) return emptyData();

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = undefined;
    }

    const data = migrate(raw);
    if (!data) {
      throw new UnreadableDataError(
        "Stored data cannot be read. Refusing to overwrite it.",
      );
    }
    return data;
  }

  private write(data: StoredData): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  async listCards(): Promise<Card[]> {
    return readable(this.read().cards);
  }

  async countUnreadableCards(): Promise<number> {
    const { cards } = this.read();
    return cards.length - readable(cards).length;
  }

  async getCard(id: string): Promise<Card | undefined> {
    return (await this.listCards()).find((card) => card.id === id);
  }

  async saveCard(card: Card): Promise<void> {
    const data = this.read();
    const index = data.cards.findIndex((c) => isCard(c) && c.id === card.id);
    if (index === -1) {
      data.cards.push(card);
    } else {
      data.cards[index] = card;
    }
    this.write(data);
  }

  async updateCard(id: string, edits: CardEdits): Promise<void> {
    const data = this.read();
    const card = data.cards.filter(isCard).find((c) => c.id === id);
    if (!card) throw new CardNotFoundError(`No card with id ${id}`);
    // An undefined follow-up date is left out of the stored JSON.
    Object.assign(card, edits);
    this.write(data);
  }

  async moveCard(id: string, status: Status): Promise<void> {
    const data = this.read();
    const card = data.cards.filter(isCard).find((c) => c.id === id);
    if (!card) throw new Error(`No card with id ${id}`);
    card.status = status;
    this.write(data);
  }

  async deleteCard(id: string): Promise<void> {
    const data = this.read();
    // Only the card on screen: entries that share its id are kept.
    const index = data.cards.findIndex((c) => isCard(c) && c.id === id);
    if (index !== -1) data.cards.splice(index, 1);
    this.write(data);
  }

  subscribe(listener: () => void): () => void {
    // The browser sends this only for writes made by other documents.
    const onStorage = (event: StorageEvent) => {
      // A null key means the whole storage was cleared.
      if (
        event.storageArea === this.storage &&
        (event.key === STORAGE_KEY || event.key === null)
      ) {
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }
}
