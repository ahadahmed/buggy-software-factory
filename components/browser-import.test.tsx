import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { IMPORTED_KEY, STORAGE_KEY } from "@/lib/storage/browser-cards";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

afterEach(() => {
  window.localStorage.clear();
});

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
    expect(screen.getByRole("status", { name: "Import notice" })).toHaveTextContent(
      "Imported 2 cards from this browser.",
    );
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
    expect(await getCardStore().listCards()).toEqual([
      card(),
      card({ id: "2", company: "Globex", status: "Offer" }),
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

  it("is not offered when the shared board has cards", async () => {
    keepInBrowser([card()]);
    await getCardStore().addCard(card({ id: "9", company: "Shared" }));
    await renderBoard();
    await screen.findByText("Shared");
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
  });

  it("is not offered when the shared board holds only rows it cannot show", async () => {
    keepInBrowser([card()]);
    await harness.sql("INSERT INTO cards VALUES ('bad', 'Bad', 'Dev', '', '', 'Ghosted', NULL, 1)");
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
    expect(browserCopy()).toBe("{not json");
  });

  it("imports nothing when cards were added elsewhere meanwhile", async () => {
    keepInBrowser([card()]);
    const before = browserCopy();
    await renderBoard();
    const button = await screen.findByRole("button", { name: IMPORT });
    await harness.database.store.addCard(card({ id: "9", company: "Elsewhere" }));
    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cards were added to the shared board meanwhile, so nothing was imported.",
    );
    expect(await screen.findByText("Elsewhere")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: IMPORT })).toBeNull();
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
    expect(await harness.database.store.readBoard()).toMatchObject({ cards: [] });

    vi.restoreAllMocks();
    fireEvent.click(screen.getByRole("button", { name: IMPORT }));
    expect(await screen.findByText("Acme")).toBeInTheDocument();
  });
});
