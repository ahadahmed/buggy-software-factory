import type {
  Backup,
  BoardData,
  Card,
  CardEdits,
  CardWithHistory,
  CsvImportPlan,
  RestorePlan,
  Status,
} from "./types";

// The only interface components may use for card data. The cards live in a
// shared database; every change says what the view showed, and is refused
// with CardChangedError when the card changed elsewhere since, so a stale view
// never silently overwrites a newer change.
//
// Each card has a status history, kept by the server: adding a card records
// its first status, and a move to another status records the new one. Edits,
// and changes that fail or are refused, record nothing.
export interface CardStore {
  // The cards with their history, and the count of stored entries that are
  // not valid cards (they are kept, but never listed).
  readBoard(): Promise<Omit<BoardData, "token">>;
  listCards(): Promise<CardWithHistory[]>;
  // Stores a new card. Never replaces a stored one.
  addCard(card: Card): Promise<void>;
  // Changes only the given fields, and only if they still hold the values in
  // `base`, the card as the view showed it. Never creates a card: throws
  // CardNotFoundError when it is gone.
  updateCard(id: string, edits: CardEdits, base: Card): Promise<void>;
  // Moves the card, if it is still in `from`.
  moveCard(id: string, status: Status, from: Status): Promise<void>;
  // Deletes the card, if it is still exactly `base`. A card that is already
  // gone is not an error.
  deleteCard(id: string, base: Card): Promise<void>;
  // Everything stored, for download. Works when the stored data cannot be read,
  // and then returns it as it is.
  exportBackup(): Promise<Backup>;
  // Checks a backup file and says what restoring it would replace. Writes
  // nothing. Throws InvalidBackupError, with a reason for the user, unless the
  // whole file is valid, and NewerDataError for data a newer version wrote.
  planRestore(backup: string): Promise<RestorePlan>;
  // A plan that replaces everything stored with an empty board.
  planReset(): Promise<RestorePlan>;
  // Replaces everything stored, including data that cannot be read. Checks the
  // file again, and throws DataChangedError without writing when the stored
  // data is no longer what the plan described.
  applyRestore(plan: RestorePlan): Promise<void>;
  // Copies cards (from this browser's old storage) into an empty database,
  // with no history. Throws DataChangedError, writing nothing, when any card
  // is stored.
  importCards(cards: Card[]): Promise<void>;
  // Checks a CSV file and says what importing it would add. Writes nothing.
  // Throws InvalidCsvError, with a reason for the user, unless every row is
  // valid and the board has room.
  planCsvImport(text: string): Promise<CsvImportPlan>;
  // Adds every card of the plan, or none, each with a first history entry.
  // Never replaces or changes a stored card. Applying the same plan again adds nothing. Throws DataChangedError,
  // writing nothing, when the number of matching cards is no longer
  // plan.duplicates: plan again and ask the user again.
  importCsv(plan: CsvImportPlan): Promise<void>;
  // Calls the listener when the cards were changed elsewhere, such as in
  // another browser. Returns a function that stops it.
  subscribe(listener: () => void | Promise<void>): () => void;
}
