import type { Backup, Card, CardEdits, RestorePlan, Status } from "./types";

// The only interface components may use for card data. Every method is
// async so a database-backed implementation can replace this one later
// without changing callers.
export interface CardStore {
  listCards(): Promise<Card[]>;
  // Stored entries that are not valid cards. They are kept, but never listed.
  countUnreadableCards(): Promise<number>;
  // Inserts the card, or replaces the existing card with the same id.
  saveCard(card: Card): Promise<void>;
  // Changes only the given fields of the stored card. Never creates one: throws
  // CardNotFoundError when it is gone.
  updateCard(id: string, edits: CardEdits): Promise<void>;
  moveCard(id: string, status: Status): Promise<void>;
  deleteCard(id: string): Promise<void>;
  // Everything stored, for download. Works when the stored data cannot be read,
  // and then returns it unchanged.
  exportBackup(): Promise<Backup>;
  // Checks a backup file and says what restoring it would replace. Writes
  // nothing. Throws InvalidBackupError, with a reason for the user, unless the
  // whole file is valid.
  planRestore(backup: string): Promise<RestorePlan>;
  // A plan that replaces everything stored with an empty board.
  planReset(): Promise<RestorePlan>;
  // Replaces everything stored, including data that cannot be read. Checks the
  // file again, and throws DataChangedError without writing when the stored
  // data is no longer what the plan described.
  applyRestore(plan: RestorePlan): Promise<void>;
  // Calls the listener when the cards were changed elsewhere, such as in another
  // tab. Returns a function that stops it.
  subscribe(listener: () => void): () => void;
}
