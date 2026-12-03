import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { MAX_BACKUP_BYTES } from "@/lib/card-schema";
import { toIsoDate } from "@/lib/overdue";
import { getCardStore, type Card } from "@/lib/storage";
import {
  HIDDEN_KEY,
  IMPORTED_KEY,
  STORAGE_KEY,
} from "@/lib/storage/browser-cards";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

afterEach(() => {
  window.localStorage.clear();
});

// Files the page saves, by name.
function catchDownloads() {
  const files = new Map<string, Blob>();
  let blob: Blob | undefined;
  URL.createObjectURL = (value) => {
    blob = value as Blob;
    return "blob:test";
  };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      files.set(this.download, blob!);
    },
  );
  return files;
}

const DOWNLOAD = "Download this browser's cards";
const TODAY = toIsoDate(new Date());

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
  ...overrides,
});

// What an earlier version of the app left in this browser.
const keepInBrowser = (cards: unknown[]) =>
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, cards }));
const browserCopy = () => window.localStorage.getItem(STORAGE_KEY);

const TOO_LARGE =
  "These cards are too large to import or restore in this app (the limit is about 2,000 KB). The download is a copy to keep, or to split by hand.";

const IMPORT = /^Import \d+ cards? from this browser$/;

async function renderBoard() {
  render(<BoardLoader />);
  await waitFor(() =>
    expect(screen.getByTestId("board")).toHaveAttribute("aria-busy", "false"),
  );
}

describe("importing this browser's cards", () => {
  it("copies them into the empty shared board once, and keeps the browser's copy", async () => {
    keepInBrowser([card(), card({ id: "2", company: "Globex", status: "Offer" })]);
    const before = browserCopy();
    await renderBoard();

    const button = await screen.findByRole("button", { name: "Import 2 cards from this browser" });
    expect(screen.getByText(/leaves this browser's copy as it is/)).toBeInTheDocument();
    fireEvent.click(button);

    const offer = screen.getByRole("region", { name: "Offer" });
    expect(await within(offer).findByText("Globex")).toBeInTheDocument();
    const notice = screen.getByRole("status", { name: "Import notice" });
    expect(notice).toHaveTextContent("Imported 2 cards from this browser.");
    // The panel and its button are gone, so focus goes to what happened.
    expect(notice).toHaveFocus();
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
    // Kept before the status history existed, so they have none.
    expect(await getCardStore().listCards()).toEqual([
      { ...card(), history: [] },
      { ...card({ id: "2", company: "Globex", status: "Offer" }), history: [] },
    ]);
    expect(browserCopy()).toBe(before);
    expect(window.localStorage.getItem(IMPORTED_KEY)).not.toBeNull();
  });

  it("is not offered again in this browser, even for an empty board", async () => {
    keepInBrowser([card()]);
    window.localStorage.setItem(IMPORTED_KEY, "2026-12-01T00:00:00.000Z");
    await renderBoard();
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
  });

  it("is not offered when the shared board has cards, but a download is", async () => {
    keepInBrowser([card()]);
    const before = browserCopy();
    await getCardStore().addCard(card({ id: "9", company: "Shared" }));
    await renderBoard();
    await screen.findByText("Shared");
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
    expect(
      await screen.findByText(/The shared board already has cards, so they cannot be imported/),
    ).toBeInTheDocument();

    const files = catchDownloads();
    fireEvent.click(screen.getByRole("button", { name: DOWNLOAD }));
    const file = files.get(`job-cards-browser-${TODAY}.json`);
    expect(JSON.parse(await file!.text())).toMatchObject({
      app: "job-tracker",
      cards: [card()],
    });
    expect(browserCopy()).toBe(before);
    expect(window.localStorage.getItem(IMPORTED_KEY)).toBeNull();
    expect(window.localStorage.getItem(HIDDEN_KEY)).toBeNull();
  });

  it("can be hidden, which keeps the cards in this browser", async () => {
    keepInBrowser([card()]);
    const before = browserCopy();
    await getCardStore().addCard(card({ id: "9", company: "Shared" }));
    await renderBoard();
    fireEvent.click(await screen.findByRole("button", { name: "Hide this message" }));

    expect(screen.queryByRole("button", { name: DOWNLOAD })).toBeNull();
    const notice = screen.getByRole("status", { name: "Import notice" });
    expect(notice).toHaveTextContent("still stored in this browser");
    expect(notice).toHaveFocus();
    expect(browserCopy()).toBe(before);
    cleanup();
    await renderBoard();
    await screen.findByText("Shared");
    expect(screen.queryByRole("button", { name: DOWNLOAD })).toBeNull();
  });

  it("is not offered when the shared board holds only rows it cannot show", async () => {
    keepInBrowser([card()]);
    await harness.sql("INSERT INTO cards VALUES ('bad', 'Bad', 'Dev', '', '', 'Ghosted', NULL, 1, '[]')");
    await renderBoard();
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
  });

  it("is not offered when the browser has no cards", async () => {
    await renderBoard();
    expect(screen.getByRole("button", { name: "Add your first card" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
  });

  it("says how many entries it skips", async () => {
    keepInBrowser([card(), { id: "bad" }]);
    await renderBoard();
    await screen.findByRole("button", { name: "Import 1 card from this browser" });
    expect(screen.getByText(/1 other saved entry could not be read and will not be imported/)).toBeInTheDocument();
  });

  it("says when the browser's cards cannot be read, and offers no import", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    await renderBoard();
    expect(await screen.findByText(/they cannot be read, so they cannot be imported/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();

    const files = catchDownloads();
    fireEvent.click(screen.getByRole("button", { name: DOWNLOAD }));
    expect(await files.get(`job-cards-browser-raw-${TODAY}.txt`)!.text()).toBe("{not json");
    expect(browserCopy()).toBe("{not json");
  });

  it("imports nothing when cards were added elsewhere meanwhile", async () => {
    keepInBrowser([card()]);
    const before = browserCopy();
    await renderBoard();
    const button = await screen.findByRole("button", { name: IMPORT });
    await harness.database.store.addCard(card({ id: "9", company: "Elsewhere" }));
    fireEvent.click(button);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Cards were added to the shared board meanwhile, so nothing was imported.",
    );
    expect(alert).toHaveTextContent(`Use ${DOWNLOAD} to keep them as a backup file.`);
    expect(await screen.findByText("Elsewhere")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
    expect(screen.getByRole("button", { name: DOWNLOAD })).toBeInTheDocument();
    await waitFor(() => expect(alert).toHaveFocus());
    expect((await getCardStore().listCards()).map((c) => c.id)).toEqual(["9"]);
    expect(browserCopy()).toBe(before);
    expect(window.localStorage.getItem(IMPORTED_KEY)).toBeNull();
  });

  it("says so when the import fails, and can be tried again", async () => {
    keepInBrowser([card()]);
    await renderBoard();
    const button = await screen.findByRole("button", { name: IMPORT });
    harness.failWrites();
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not import the cards.");
    expect(screen.getByRole("button", { name: IMPORT })).toHaveFocus();
    expect(await harness.database.store.readBoard()).toMatchObject({ cards: [] });

    vi.restoreAllMocks();
    fireEvent.click(screen.getByRole("button", { name: IMPORT }));
    expect(await screen.findByText("Acme")).toBeInTheDocument();
  });

  it("says which card is too long, imports nothing and never shortens it", async () => {
    const long = card({ id: "2", company: "Globex", notes: "x".repeat(20_001) });
    keepInBrowser([card(), long]);
    const before = browserCopy();
    await renderBoard();
    const importCards = vi.spyOn(harness.transport, "importCards");
    fireEvent.click(await screen.findByRole("button", { name: IMPORT }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Nothing was imported. Card 2 in this browser (Globex, Engineer) has notes longer than 20,000 characters, the most the shared board keeps.",
    );
    expect(alert).toHaveTextContent(`Use ${DOWNLOAD}`);
    expect(alert).toHaveFocus();
    expect(importCards).not.toHaveBeenCalled();
    expect(await getCardStore().listCards()).toEqual([]);
    expect(browserCopy()).toBe(before);

    // The downloaded file keeps the whole card.
    const files = catchDownloads();
    fireEvent.click(screen.getByRole("button", { name: DOWNLOAD }));
    const file = files.get(`job-cards-browser-${TODAY}.json`)!;
    expect(JSON.parse(await file.text()).cards[1].notes).toHaveLength(20_001);
  });

  // Cards within every field limit that are `bytes` long as sent, in UTF-8.
  function cardsOfSize(bytes: number): Card[] {
    const cards = Array.from({ length: 111 }, (_, i) =>
      card({ id: String(i), notes: "é".repeat(9_000) }),
    );
    cards[110].notes = "";
    const sent = new TextEncoder().encode(JSON.stringify(cards)).length;
    cards[110].notes = "x".repeat(bytes - sent);
    return cards;
  }

  it("says the real limit when the cards are too large to send, and sends nothing", async () => {
    keepInBrowser(cardsOfSize(MAX_BACKUP_BYTES + 1));
    const before = browserCopy();
    await renderBoard();
    const importCards = vi.spyOn(harness.transport, "importCards");
    fireEvent.click(await screen.findByRole("button", { name: IMPORT }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      `Nothing was imported. ${TOO_LARGE}`,
    );
    expect(alert).toHaveTextContent(`Use ${DOWNLOAD}`);
    expect(alert).not.toHaveTextContent(/connection|Restore backup|then restore/);
    expect(alert).toHaveFocus();
    expect(importCards).not.toHaveBeenCalled();
    expect(await getCardStore().listCards()).toEqual([]);
    expect(browserCopy()).toBe(before);
  });

  it("imports cards that are exactly at the size limit", async () => {
    keepInBrowser(cardsOfSize(MAX_BACKUP_BYTES));
    await renderBoard();
    fireEvent.click(await screen.findByRole("button", { name: IMPORT }));
    expect(
      await screen.findByText(/Imported 111 cards from this browser/),
    ).toBeInTheDocument();
  });

  it("does not suggest Restore for a too-long card in a set too large to restore", async () => {
    const cards = cardsOfSize(MAX_BACKUP_BYTES + 30_000);
    cards[1].notes = "x".repeat(20_001);
    keepInBrowser(cards);
    await renderBoard();
    fireEvent.click(await screen.findByRole("button", { name: IMPORT }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      `has notes longer than 20,000 characters, the most the shared board keeps. ${TOO_LARGE}`,
    );
    expect(alert).not.toHaveTextContent(/Restore backup|Shorten/);
  });

  it("does not offer Restore for a download too large to restore, on a board with cards", async () => {
    keepInBrowser(cardsOfSize(MAX_BACKUP_BYTES + 1));
    await getCardStore().addCard(card({ id: "shared", company: "Shared" }));
    await renderBoard();

    const panel = await screen.findByText(
      /The shared board already has cards, so they cannot be imported/,
    );
    expect(panel).toHaveTextContent(TOO_LARGE);
    expect(panel).not.toHaveTextContent("Restore backup");
  });
});
