import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

const card = { id: "1", company: "Acme", role: "Dev", status: "Saved" as const, link: "", notes: "" };

async function renderWithCard() {
  await getCardStore().addCard(card);
  render(<BoardLoader />);
  await screen.findByText("Acme");
}

// Everything stored, to show that a refused change wrote nothing.
const everything = async () => ({
  cards: (await harness.database.client.execute("SELECT * FROM cards")).rows,
  meta: (await harness.database.client.execute("SELECT * FROM meta")).rows,
});

const insertUnreadable = () =>
  harness.sql("INSERT INTO cards VALUES ('2', 'Bad', 'Dev', '', '', 'Ghosted', NULL, 9, '[]')");

function move(to: string) {
  fireEvent.click(screen.getByRole("button", { name: "Move Acme, Dev to" }));
  fireEvent.click(screen.getByRole("button", { name: to }));
}

describe("storage errors", () => {
  it("says so when the cards cannot be loaded, and offers no empty board", async () => {
    harness.failReads();
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your saved cards");
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add card" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Start an empty board" })).toBeNull();
  });

  it("asks for a reload when the data is from a newer version", async () => {
    await harness.sql("UPDATE meta SET data_version = 99");
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("newer version of this app. Nothing was changed. Reload");
    expect(screen.queryByRole("button", { name: "Start an empty board" })).toBeNull();
  });

  it("says unreadable data is untouched, and offers no way to overwrite it but a confirmed reset", async () => {
    await getCardStore().addCard(card);
    await harness.sql("UPDATE meta SET data_version = 'x'");
    const before = await everything();
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was changed");
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add your first card" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add card" })).toBeDisabled();
    expect(await everything()).toEqual(before);
  });

  it("does not write when the data becomes unreadable after the load", async () => {
    await renderWithCard();
    await harness.sql("UPDATE meta SET data_version = 'x'");
    const before = await everything();
    move("Applied");
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was changed");
    expect(await everything()).toEqual(before);
  });

  it("shows the other cards and says one could not be read", async () => {
    await getCardStore().addCard(card);
    await insertUnreadable();
    render(<BoardLoader />);
    expect(await screen.findByText("Acme")).toBeInTheDocument();
    const warning = screen.getByRole("status", { name: "Storage warning" });
    expect(warning).toHaveTextContent("Saved cards that could not be read: 1");
    // Download backup keeps them; only the board and the CSV leave them out.
    expect(warning).toHaveTextContent(
      "They are not shown or in the CSV export, but are still stored and in Download backup.",
    );
  });

  it("keeps the form and its input open when a save fails", async () => {
    render(<BoardLoader />);
    fireEvent.click(await screen.findByRole("button", { name: "Add your first card" }));
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "Globex" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "QA" } });
    harness.failWrites();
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
    harness.failWrites();
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not delete the card");
  });

  it("says so when a move fails and leaves the card where it was", async () => {
    await renderWithCard();
    harness.failWrites();
    move("Applied");
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not move the card");
    const saved = screen.getByRole("region", { name: "Saved" });
    expect(within(saved).getByText("Acme")).toBeInTheDocument();
  });

  it("keeps the edit open when it fails, and clears the message on success", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit Acme, Dev" }));
    harness.failWrites();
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
    harness.failWrites();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks for a reload when newer data appears before a write", async () => {
    await renderWithCard();
    await harness.sql("UPDATE meta SET data_version = 99");
    move("Applied");
    expect(await screen.findByRole("alert")).toHaveTextContent("newer version");
    // Once the board gives way to that message, the move does not repeat it.
    await waitFor(() => expect(screen.queryByRole("region", { name: "Saved" })).toBeNull());
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("does not bring a move's copy of the load message back over a repaired board", async () => {
    await renderWithCard();
    const { rows } = await harness.database.client.execute("SELECT data_version FROM meta");
    await harness.sql("UPDATE meta SET data_version = 99");
    move("Applied");
    await waitFor(() => expect(screen.queryByRole("region", { name: "Saved" })).toBeNull());
    await harness.sql(`UPDATE meta SET data_version = ${Number(rows[0].data_version)}`);
    await harness.elsewhere((server) => server.addCard({ ...card, id: "2", company: "Hooli" }));
    expect(await screen.findByText("Hooli")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("focuses the message and stops export when the re-read after a write fails", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Delete Acme, Dev" }));
    vi.spyOn(harness.transport, "readBoard").mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveFocus());
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("updates the unreadable count after a change", async () => {
    await renderWithCard();
    await insertUnreadable();
    move("Applied");
    expect(await screen.findByText(/could not be read: 1/)).toBeInTheDocument();
  });
});

describe("changes made elsewhere that this board has not seen yet", () => {
  it("refuses a move, and shows where the card is now", async () => {
    await renderWithCard();
    await harness.database.store.moveCard("1", "Offer", "Saved");
    move("Applied");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This card was moved or changed elsewhere. Nothing was moved.",
    );
    const offer = screen.getByRole("region", { name: "Offer" });
    expect(await within(offer).findByText("Acme")).toBeInTheDocument();
    expect((await getCardStore().listCards())[0].status).toBe("Offer");
  });

  it("does not say the board shows the card when it cannot be read again", async () => {
    await renderWithCard();
    await harness.database.store.moveCard("1", "Offer", "Saved");
    const read = vi
      .spyOn(harness.transport, "readBoard")
      .mockRejectedValue(new TypeError("Failed to fetch"));
    move("Applied");
    await waitFor(() => expect(screen.queryByRole("region", { name: "Saved" })).toBeNull());
    const messages = () => screen.queryAllByRole("alert").map((a) => a.textContent).join(" ");
    expect(messages()).toContain("Acme, Dev: This card was moved or changed elsewhere. Nothing was moved.");
    expect(messages()).not.toContain("The board now shows");
    // True again once the board is back.
    read.mockRestore();
    await harness.poll();
    expect(await screen.findByRole("region", { name: "Offer" })).toBeInTheDocument();
    expect(messages()).toContain("Nothing was moved. The board now shows where it is.");
  });

  it("refuses an edit to a field changed elsewhere, and keeps the input", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit Acme, Dev" }));
    await harness.database.store.updateCard("1", { role: "Elsewhere" }, card);
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Here" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This card was changed elsewhere after you opened it. Nothing was saved.",
    );
    expect(screen.getByLabelText("Role")).toHaveValue("Here");
    expect((await getCardStore().listCards())[0].role).toBe("Elsewhere");
  });

  it("refuses a delete of a card changed elsewhere, and shows it as it is", async () => {
    await renderWithCard();
    fireEvent.click(screen.getByRole("button", { name: "Delete Acme, Dev" }));
    await harness.database.store.updateCard("1", { role: "Lead" }, card);
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This card was changed elsewhere. Nothing was deleted.",
    );
    await waitFor(() => expect(dialog).toHaveTextContent("Acme, Lead"));
    expect(await getCardStore().listCards()).toHaveLength(1);

    // Confirming again deletes the card as it is now.
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await getCardStore().listCards()).toEqual([]);
  });
});
