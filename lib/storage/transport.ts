import type { Result } from "./result";
import type {
  Backup,
  BoardData,
  Card,
  NewCard,
  RestorePlan,
  Status,
} from "./types";

// Field changes as sent to the server: null clears the follow-up date.
export type EditsInput = Partial<
  Pick<Card, "company" | "role" | "link" | "notes">
> & { followUpDate?: string | null };

// How the browser reaches the server. http-transport.ts is the real one;
// tests pass the server handlers directly.
export type CardTransport = {
  readBoard(): Promise<Result<BoardData>>;
  token(): Promise<Result<string>>;
  exportBackup(): Promise<Result<Backup>>;
  addCard(card: Card): Promise<Result<string>>;
  updateCard(id: string, edits: EditsInput, base: Card): Promise<Result<string>>;
  moveCard(id: string, status: Status, from: Status): Promise<Result<string>>;
  deleteCard(id: string, base: Card): Promise<Result<string>>;
  planRestore(text: string): Promise<Result<RestorePlan>>;
  applyRestore(text: string, snapshot: string): Promise<Result<string>>;
  importCards(cards: Card[]): Promise<Result<string>>;
  planCsvImport(
    text: string,
  ): Promise<Result<{ cards: NewCard[]; duplicates: number }>>;
  importCsv(
    text: string,
    importId: string,
    duplicates: number,
  ): Promise<Result<string>>;
};
