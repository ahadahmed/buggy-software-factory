import type { Card, Status } from "./types";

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
  moveCard(id: string, status: Status): Promise<void>;
  deleteCard(id: string): Promise<void>;
}
