import { parseBackup, serializeBackup } from "./backup";
import type { CardStore } from "./card-store";
import {
  CardNotFoundError,
  DataChangedError,
  NewerDataError,
  UnreadableDataError,
} from "./errors";
import { CURRENT_VERSION, isCard, migrate } from "./stored-data";
import type {
  Backup,
  Card,
  CardEdits,
  RestorePlan,
  Status,
  StoredData,
} from "./types";

export const STORAGE_KEY = "job-tracker:cards";

export { CURRENT_VERSION, migrate } from "./stored-data";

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

// Stored data that exists but this version of the app cannot use.
function cannotRead(error: unknown): boolean {
  return error instanceof UnreadableDataError || error instanceof NewerDataError;
}

function emptyData(): StoredData {
  return { version: CURRENT_VERSION, cards: [] };
}

export class LocalStorageCardStore implements CardStore {
  constructor(private readonly storage: Storage = window.localStorage) {}

  // Throws rather than return an empty board for data it cannot read, so that
  // no write can replace it. `cards` still holds the entries that are not
  // cards, so that writes keep them.
  private read(): StoredData {
    return this.parse(this.storage.getItem(STORAGE_KEY));
  }

  private parse(text: string | null): StoredData {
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

  async exportBackup(): Promise<Backup> {
    const text = this.storage.getItem(STORAGE_KEY);
    try {
      const entries = this.parse(text).cards;
      return {
        readable: true,
        text: serializeBackup(entries),
        unrestorable: entries.length - readable(entries).length,
      };
    } catch (error) {
      if (text !== null && cannotRead(error)) return { readable: false, text };
      throw error;
    }
  }

  async planRestore(backup: string): Promise<RestorePlan> {
    const { cards } = parseBackup(backup);
    const snapshot = this.storage.getItem(STORAGE_KEY);
    let current: RestorePlan["current"];
    let newer = false;
    try {
      const entries = this.parse(snapshot).cards;
      const shown = readable(entries).length;
      current = { cards: shown, unreadable: entries.length - shown };
    } catch (error) {
      if (!cannotRead(error)) throw error;
      current = null;
      newer = error instanceof NewerDataError;
    }
    return { cards, current, newer, text: backup, snapshot };
  }

  async planReset(): Promise<RestorePlan> {
    return this.planRestore(serializeBackup([]));
  }

  // The one write that does not read the stored data first, so that it can
  // replace data this app cannot read. The plan says what it replaces.
  async applyRestore(plan: RestorePlan): Promise<void> {
    const { cards } = parseBackup(plan.text);
    if (this.storage.getItem(STORAGE_KEY) !== plan.snapshot) {
      throw new DataChangedError(
        "The stored data changed after the restore was planned.",
      );
    }
    this.write({ version: CURRENT_VERSION, cards });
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
