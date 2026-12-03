import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { DATABASE_VERSION } from "@/lib/storage/stored-data";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));

afterEach(() => {
  query = "";
});

const card = (company: string): Card => ({
  id: company,
  company,
  role: "Dev",
  link: "",
  notes: "",
  status: "Saved",
});

async function renderWith(...companies: string[]) {
  for (const company of companies) {
    await getCardStore().addCard(card(company));
  }
  render(<BoardLoader />);
  await screen.findByRole("button", {
    name: companies.length ? `Edit ${companies[0]}, Dev` : "Add your first card",
  });
}

// The board's next check for changes, as on its timer or on focus.
const notify = () => harness.poll();

// A change made in another browser, followed by this board's next check.
const elsewhere = (change: () => unknown) =>
  harness.elsewhere(() => change());

// The other browser's view of the server.
const server = () => harness.database.store;
const sql = (statement: string) => () => harness.sql(statement);
const unreadable = sql("UPDATE meta SET data_version = 'x'");
const readable = sql(`UPDATE meta SET data_version = ${DATABASE_VERSION}`);

// fireEvent.click does not focus, so focus first, as a keyboard user would.
function press(element: HTMLElement) {
  element.focus();
  fireEvent.click(element);
}

const button = (name: string) => screen.getByRole("button", { name });
const column = (name: string) => screen.getByRole("region", { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const closed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const warning = () => screen.getByRole("status", { name: "Storage warning" });

describe("saving an out-of-date edit", () => {
  it.each(["with", "without"])(
    "keeps a move made elsewhere, %s the storage event",
    async (how) => {
      await renderWith("Acme");
      press(button("Edit Acme, Dev"));
      await server().moveCard("Acme", "Offer", "Saved");
      if (how === "with") await notify();
      type("Role", "Lead");
      press(button("Save"));
      await closed();

      expect(within(column("Offer")).getByText("Lead")).toBeInTheDocument();
      expect(((await getCardStore().listCards()).find((c) => c.id === "Acme"))?.status).toBe("Offer");
      expect(button("Edit Acme, Lead")).toHaveFocus();
    },
  );

  it("keeps fields that were edited elsewhere and not here", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    await server().updateCard("Acme", { notes: "from the other" }, card("Acme"));
    type("Role", "Lead");
    press(button("Save"));
    await closed();
    expect((await getCardStore().listCards()).find((c) => c.id === "Acme")).toMatchObject({
      role: "Lead",
      notes: "from the other",
    });
  });

  it.each(["with", "without"])(
    "does not recreate a card deleted elsewhere, %s the storage event",
    async (how) => {
      await renderWith("Acme", "Globex");
      press(button("Edit Acme, Dev"));
      await server().deleteCard("Acme", card("Acme"));
      if (how === "with") await notify();
      type("Role", "Lead");
      press(button("Save"));

      const dialog = screen.getByRole("dialog");
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Nothing was saved",
      );
      expect(screen.getByLabelText("Role")).toHaveValue("Lead");
      expect(await getCardStore().listCards()).toEqual([
        { ...card("Globex"), history: [expect.objectContaining({ status: "Saved" })] },
      ]);

      if (how === "with") {
        press(button("Cancel"));
        expect(button("Add card")).toHaveFocus();
      }
    },
  );
});

describe("a change in another browser", () => {
  it("shows a move and a delete", async () => {
    await renderWith("Acme", "Globex");
    await elsewhere(() => server().moveCard("Acme", "Offer", "Saved"));
    expect(within(column("Offer")).getByText("Acme")).toBeInTheDocument();
    await elsewhere(() => server().deleteCard("Globex", card("Globex")));
    expect(screen.queryByText("Globex")).toBeNull();
  });

  it("updates the unreadable count", async () => {
    await renderWith("Acme");
    await elsewhere(
      sql("INSERT INTO cards VALUES ('bad', 'Bad', 'Dev', '', '', 'Ghosted', NULL, 9, '[]')"),
    );
    expect(warning()).toHaveTextContent("could not be read: 1");
    await elsewhere(sql("DELETE FROM cards WHERE id = 'bad'"));
    expect(warning()).toBeEmptyDOMElement();
  });

  it.each([
    ["newer", "99", "newer version"],
    ["unreadable", "'x'", "Nothing was changed"],
  ])("shows %s data, then recovers", async (_, version, message) => {
    await renderWith("Acme");
    button("Edit Acme, Dev").focus();
    await elsewhere(sql(`UPDATE meta SET data_version = ${version}`));
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("alert")).toHaveFocus();
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(button("Add card")).toBeDisabled();

    await elsewhere(readable);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button("Add card")).toBeEnabled();
    expect(button("Add card")).toHaveFocus();
    expect(within(column("Saved")).getByText("Acme")).toBeInTheDocument();
  });

  it("leaves focus on the filter when the data turns unreadable", async () => {
    await renderWith("Acme");
    screen.getByLabelText("Show").focus();
    await elsewhere(unreadable);
    expect(screen.getByLabelText("Show")).toHaveFocus();
  });

  it("empties the board when every card is deleted", async () => {
    await renderWith("Acme");
    button("Export CSV").focus();
    await elsewhere(sql("DELETE FROM cards"));
    expect(screen.queryByText("Acme")).toBeNull();
    expect(button("Add your first card")).toBeInTheDocument();
    expect(button("Add card")).toHaveFocus();
  });

  it.each(["Edit", "Delete", "Move"])(
    "keeps focus on the %s control of a card moved elsewhere",
    async (kind) => {
      await renderWith("Acme");
      const name = kind === "Move" ? "Move Acme, Dev to" : `${kind} Acme, Dev`;
      button(name).focus();
      await elsewhere(() => server().moveCard("Acme", "Offer", "Saved"));
      expect(column("Offer")).toContainElement(button(name));
      expect(button(name)).toHaveFocus();
    },
  );

  it.each([
    ["deleted", () => server().deleteCard("Acme", card("Acme"))],
    ["hidden by the filter", () => server().moveCard("Acme", "Offer", "Saved")],
  ])("moves focus to Add card when the card is %s", async (_, change) => {
    query = "status=saved";
    await renderWith("Acme", "Globex");
    button("Edit Acme, Dev").focus();
    await elsewhere(change);
    expect(button("Add card")).toHaveFocus();
  });

  it("moves focus to Add card when the first-card button goes", async () => {
    await renderWith();
    button("Add your first card").focus();
    await elsewhere(() => server().addCard(card("Acme")));
    expect(button("Add card")).toHaveFocus();
  });

  it("does not pull focus to a card moved here earlier", async () => {
    await renderWith("Acme");
    press(button("Move Acme, Dev to"));
    press(button("Offer"));
    await within(column("Offer")).findByText("Acme");
    (document.activeElement as HTMLElement).blur();
    await elsewhere(() => server().moveCard("Acme", "Applied", "Offer"));
    expect(document.body).toHaveFocus();
  });

  it("leaves an open form alone, and Cancel returns to the card", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    type("Role", "Lead");
    screen.getByLabelText("Role").focus();
    await elsewhere(() => server().moveCard("Acme", "Offer", "Saved"));
    expect(screen.getByLabelText("Role")).toHaveFocus();
    expect(screen.getByLabelText("Role")).toHaveValue("Lead");
    press(button("Cancel"));
    expect(column("Offer")).toContainElement(button("Edit Acme, Dev"));
    expect(button("Edit Acme, Dev")).toHaveFocus();
  });

  it("keeps the open form when the data turns unreadable", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    await elsewhere(unreadable);
    expect(screen.getByLabelText("Company")).toHaveFocus();
    press(button("Save"));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText(/Nothing was changed/)).toBeVisible();
    press(button("Cancel"));
    expect(screen.getByRole("alert")).toHaveFocus();
    const meta = await harness.database.client.execute("SELECT data_version FROM meta");
    expect(meta.rows[0].data_version).toBe("x");
  });

  it("names the card as it is now in the delete confirmation", async () => {
    await renderWith("Acme");
    press(button("Delete Acme, Dev"));
    await elsewhere(() =>
      server().updateCard("Acme", { role: "Lead" }, card("Acme")),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Acme, Lead");
  });
});

describe("a board that could not reach the server", () => {
  it("loads the cards on its next check once the server answers", async () => {
    await getCardStore().addCard(card("Acme"));
    const read = vi
      .spyOn(harness.transport, "readBoard")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your saved cards");

    await notify();
    expect(within(column("Saved")).getByText("Acme")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe("repeated failed refreshes", () => {
  it("do not move focus on a later, unrelated render", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    screen.getByLabelText("Company").focus();
    await elsewhere(unreadable);
    await elsewhere(sql("UPDATE meta SET data_version = 'y'"));
    press(button("Save"));
    await screen.findByText(/Nothing was changed/, { selector: "form p" });
    expect(button("Save")).toHaveFocus();
  });
});
