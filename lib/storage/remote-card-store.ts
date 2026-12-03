import { backupSizeProblem, serializeBackup } from "./backup";
import { InvalidBackupError } from "./errors";
import type { CardStore } from "./card-store";
import { cardFields } from "./stored-data";
import { unwrap, type Result } from "./result";
import type { CardTransport, EditsInput } from "./transport";
import type {
  Card,
  CardEdits,
  CardWithHistory,
  CsvImportPlan,
  RestorePlan,
  Status,
} from "./types";

// How often an open, visible board asks whether anything changed.
export const POLL_INTERVAL = 5_000;

// The token after a read that did not reach the server. No real token equals
// it.
const UNKNOWN = "unknown";

// Undefined cannot be sent to the server reliably; null clears the date.
function toInput(edits: CardEdits): EditsInput {
  const { followUpDate, ...rest } = edits;
  return "followUpDate" in edits
    ? { ...rest, followUpDate: followUpDate ?? null }
    : rest;
}

/**
 * The CardStore the browser uses: the shared database, reached through a
 * transport. It notices changes made elsewhere by asking the server for the
 * change token while the page is visible, when the window gets focus, and
 * every POLL_INTERVAL.
 */
export class RemoteCardStore implements CardStore {
  // The change token of the data last read or written here.
  private token: string | undefined;
  // Counts completed writes, so that a token check that overlapped one is
  // ignored rather than reported as a change from elsewhere.
  private writes = 0;
  private listeners = new Set<() => void | Promise<void>>();
  private stopPolling: (() => void) | undefined;

  constructor(
    private readonly transport: CardTransport,
    private readonly interval = POLL_INTERVAL,
  ) {}

  private async write(result: Promise<Result<string>>): Promise<void> {
    const token = unwrap(await result);
    this.writes++;
    this.token = token;
  }

  async readBoard() {
    let result;
    try {
      result = await this.transport.readBoard();
    } catch (error) {
      // The server was not reached, so nothing is known about the data. The
      // next check that reaches it reports a change, and the board reads again.
      this.token = UNKNOWN;
      throw error;
    }
    const { cards, unreadable, token } = unwrap(result);
    this.token = token;
    return { cards, unreadable };
  }

  async listCards(): Promise<CardWithHistory[]> {
    return (await this.readBoard()).cards;
  }

  addCard(card: Card) {
    return this.write(this.transport.addCard(cardFields(card)));
  }

  updateCard(id: string, edits: CardEdits, base: Card) {
    return this.write(
      this.transport.updateCard(id, toInput(edits), cardFields(base)),
    );
  }

  moveCard(id: string, status: Status, from: Status) {
    return this.write(this.transport.moveCard(id, status, from));
  }

  deleteCard(id: string, base: Card) {
    return this.write(this.transport.deleteCard(id, cardFields(base)));
  }

  async exportBackup() {
    return unwrap(await this.transport.exportBackup());
  }

  async planRestore(backup: string): Promise<RestorePlan> {
    // The server would refuse the request before reading it, with no reason.
    const tooLarge = backupSizeProblem(backup);
    if (tooLarge) throw new InvalidBackupError(tooLarge);
    return unwrap(await this.transport.planRestore(backup));
  }

  planReset() {
    return this.planRestore(serializeBackup([]));
  }

  applyRestore(plan: RestorePlan) {
    return this.write(this.transport.applyRestore(plan.text, plan.snapshot));
  }

  importCards(cards: Card[]) {
    return this.write(this.transport.importCards(cards.map(cardFields)));
  }

  async planCsvImport(text: string): Promise<CsvImportPlan> {
    const planned = unwrap(await this.transport.planCsvImport(text));
    return { text, importId: crypto.randomUUID(), ...planned };
  }

  importCsv(plan: CsvImportPlan) {
    return this.write(
      this.transport.importCsv(plan.text, plan.importId, plan.duplicates),
    );
  }

  // Asks the server for the change token, and calls the listeners when it
  // differs from the last one seen here. Resolves when they are done.
  async checkForChanges(): Promise<void> {
    const writes = this.writes;
    let result: Result<string>;
    try {
      result = await this.transport.token();
    } catch {
      // Offline or signed out: the next check tries again.
      return;
    }
    if (writes !== this.writes) return;
    // A failure is a state too: when it ends, the board reads again.
    const token = result.ok ? result.value : `failed:${result.error}`;
    if (this.token === undefined || token === this.token) {
      this.token ??= token;
      return;
    }
    this.token = token;
    await Promise.all([...this.listeners].map((listener) => listener()));
  }

  subscribe(listener: () => void | Promise<void>): () => void {
    this.listeners.add(listener);
    this.stopPolling ??= this.startPolling();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.stopPolling?.();
        this.stopPolling = undefined;
      }
    };
  }

  private startPolling(): () => void {
    const check = () => {
      if (document.visibilityState === "visible") void this.checkForChanges();
    };
    const timer = window.setInterval(check, this.interval);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }
}
