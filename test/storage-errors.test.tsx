import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";
import { STORAGE_KEY } from "@/lib/storage/local-storage-adapter";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const card = { id: "1", company: "Acme", role: "Dev", status: "Saved" as const, link: "", notes: "" };

function failWrites() {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
}

async function renderWithCard() {
  await getCardStore().saveCard(card);
  render(<BoardLoader />);
  await screen.findByText("Acme");
}

describe("storage errors", () => {
  it("says so when the cards cannot be read, and offers no empty board", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not read your saved cards");
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add card" })).toBeDisabled();
  });

  it("asks for a reload when the data is from a newer version", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 99, cards: [] }));
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("newer version of this app. Reload");
  });

  it("says unreadable data is untouched, and offers no way to overwrite it", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was changed");
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add your first card" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add card" })).toBeDisabled();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("{not json");
  });

  it("does not write when the data becomes unreadable after the load", async () => {
    await renderWithCard();
    window.localStorage.setItem(STORAGE_KEY, "null");
    fireEvent.click(screen.getByRole("button", { name: "Move Acme, Dev to" }));
    fireEvent.click(screen.getByRole("button", { name: "Applied" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was changed");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("null");
  });

  it("shows the other cards and says one could not be read", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, cards: [card, { ...card, id: "2", status: "Ghosted" }] }),
    );
    render(<BoardLoader />);
    expect(await screen.findByText("Acme")).toBeInTheDocument();
    const warning = screen.getByRole("status", { name: "Storage warning" });
    expect(warning).toHaveTextContent("Saved cards that could not be read: 1");
    // Download backup keeps them; only the board and the CSV leave them out.
    expect(warning).toHaveTextContent(
      "They are not shown or in the CSV export, but are still in this browser's storage and in Download backup.",
    );
  });

  it("keeps the form and its input open when a save fails", async () => {
    render(<BoardLoader />);
    fireEvent.click(await screen.findByRole("button", { name: "Add card" }));
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "Globex" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "QA" } });
    failWrites();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not save the card");
    expect(screen.getByLabelText("Company")).toHaveValue("Globex");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the confirmation open when a delete fails", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Delete Acme, Dev" }));
    failWrites();
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not delete the card");
  });

  it("says so when a move fails and leaves the card where it was", async () => {
    await renderWithCard();
    failWrites();
    fireEvent.click(screen.getByRole("button", { name: "Move Acme, Dev to" }));
    fireEvent.click(screen.getByRole("button", { name: "Applied" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not move the card");
    const saved = screen.getByRole("region", { name: "Saved" });
    expect(within(saved).getByText("Acme")).toBeInTheDocument();
  });

  it("keeps the edit open when it fails, and clears the message on success", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit Acme, Dev" }));
    failWrites();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save the card");
    vi.restoreAllMocks();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops the save message when the next try fails validation", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit Acme, Dev" }));
    failWrites();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks for a reload when newer data appears before a write", async () => {
    await renderWithCard();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 99, cards: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Move Acme, Dev to" }));
    fireEvent.click(screen.getByRole("button", { name: "Applied" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("newer version");
  });

  it("focuses the message and stops export when the re-read after a write fails", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Delete Acme, Dev" }));
    const read = Storage.prototype.getItem;
    let reads = 0;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
      if (++reads > 1) throw new DOMException("blocked", "SecurityError");
      return read.call(this, key);
    });
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveFocus());
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("updates the unreadable count after a change", async () => {
    await renderWithCard();
    const data = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    data.cards.push({ id: "bad" });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    fireEvent.click(screen.getByRole("button", { name: "Move Acme, Dev to" }));
    fireEvent.click(screen.getByRole("button", { name: "Applied" }));
    expect(await screen.findByText(/could not be read: 1/)).toBeInTheDocument();
  });
});
