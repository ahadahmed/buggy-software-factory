import { serializeBackup } from "./backup";
import { NewerDataError } from "./errors";
import { isCard, migrate } from "./stored-data";
import type { Card } from "./types";

// Where the app kept cards in each browser before the shared database. Only
// read, never written or cleared, so that copy stays as it was.
export const STORAGE_KEY = "job-tracker:cards";
// Set in a browser after its cards were imported, so the offer is made once.
export const IMPORTED_KEY = "job-tracker:imported";
// Set when the user hides the message about this browser's cards.
export const HIDDEN_KEY = "job-tracker:import-hidden";

export type BrowserCards = (
  | { readable: true; cards: Card[]; unreadable: number }
  // Stored, but in no shape this version can read, or from a newer version.
  | { readable: false }
) & {
  // A file holding everything stored, so nothing is lost: a backup file of
  // every entry, whole, or the stored text itself when it cannot be read.
  download: string;
};

// The cards this browser kept before the shared database, or null when it
// has none or they were already imported. Never throws: storage that cannot
// be reached counts as none.
export function readBrowserCards(
  storage: Storage = window.localStorage,
): BrowserCards | null {
  let text: string | null;
  try {
    if (storage.getItem(IMPORTED_KEY) !== null) return null;
    if (storage.getItem(HIDDEN_KEY) !== null) return null;
    text = storage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (text === null) return null;

  let data;
  try {
    data = migrate(JSON.parse(text));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof NewerDataError) {
      return { readable: false, download: text };
    }
    throw error;
  }
  if (!data) return { readable: false, download: text };

  // The first entry with each id, as the board showed them, without fields
  // this version does not store.
  const ids = new Set<string>();
  const cards = data.cards
    .filter(isCard)
    .filter((card) => {
      if (ids.has(card.id)) return false;
      ids.add(card.id);
      return true;
    })
    .map(({ id, company, role, link, notes, status, followUpDate }) =>
      followUpDate === undefined
        ? { id, company, role, link, notes, status }
        : { id, company, role, link, notes, status, followUpDate },
    );
  if (data.cards.length === 0) return null;
  return {
    readable: true,
    cards,
    unreadable: data.cards.length - cards.length,
    download: serializeBackup(data.cards),
  };
}

// Stops showing the message about this browser's cards. The cards stay stored.
export function hideBrowserCards(storage: Storage = window.localStorage): void {
  try {
    storage.setItem(HIDDEN_KEY, new Date().toISOString());
  } catch {
    // Without the note the message shows again on the next visit.
  }
}

// Remembers that this browser's cards were imported. The cards stay stored.
export function markBrowserCardsImported(
  storage: Storage = window.localStorage,
): void {
  try {
    storage.setItem(IMPORTED_KEY, new Date().toISOString());
  } catch {
    // Without the note the offer shows again, but only for an empty board.
  }
}
