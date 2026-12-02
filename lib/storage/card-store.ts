import type { Card, CardEdits, Status } from "./types";

// The only interface components may use for card data. Every method is
// async so a database-backed implementation can replace this one later
// without changing callers.
export interface CardStore {
  listCards(): Promise<Card[]>;
  // Stored entries that are not valid cards. They are kept, but never listed.
  countUnreadableCards(): Promise<number>;
  getCard(id: string): Promise<Card | undefined>;
  // Inserts the card, or replaces the existing card with the same id.
  saveCard(card: Card): Promise<void>;
  // Changes only the given fields of the stored card. Never creates one: throws
  // CardNotFoundError when it is gone.
  updateCard(id: string, edits: CardEdits): Promise<void>;
  moveCard(id: string, status: Status): Promise<void>;
  deleteCard(id: string): Promise<void>;
  // Calls the listener when the cards were changed elsewhere, such as in another
  // tab. Returns a function that stops it.
  subscribe(listener: () => void): () => void;
}
