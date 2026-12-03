import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  act,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const seed = () =>
  getCardStore().addCard({
    id: "1",
    company: "Acme",
    role: "Engineer",
    link: "",
    notes: "",
    status: "Applied",
  });

describe("BoardLoader", () => {
  it("adds a card to Saved and stores it", async () => {
    render(<BoardLoader />);
    click("Add card");
    type("Company", "Acme");
    type("Role", "Engineer");
    click("Save");

    const saved = screen.getByRole("region", { name: "Saved" });
    expect(await within(saved).findByText("Acme")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("edits a card in place", async () => {
    await seed();
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit Acme, Engineer" }),
    );
    type("Company", "Initech");
    click("Save");

    const applied = screen.getByRole("region", { name: "Applied" });
    expect(await within(applied).findByText("Initech")).toBeInTheDocument();
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("keeps the card when deletion is cancelled", async () => {
    await seed();
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    click("Cancel");

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("deletes the card after confirmation", async () => {
    await seed();
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Acme");
    click("Delete");

    await waitFor(() =>
      expect(screen.queryByText("Acme")).not.toBeInTheDocument(),
    );
    expect(await getCardStore().listCards()).toEqual([]);
  });

  it("shows a field error, not a connection error, for text over the limit", async () => {
    render(<BoardLoader />);
    click("Add card");
    type("Company", "Acme");
    type("Role", "Engineer");
    type("Notes", "x".repeat(20_001));
    click("Save");

    expect(
      screen.getByText("Notes must be at most 20,000 characters"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText(/Check your connection/)).toBeNull();
    expect(await getCardStore().listCards()).toEqual([]);
  });

  it("lets a stored card that is over a limit be edited into shape", async () => {
    // Not something the app writes; a card from before the limits, say.
    await harness.sql(
      `INSERT INTO cards VALUES ('1', 'Acme', 'Engineer', '', '${"x".repeat(20_001)}', 'Saved', NULL, 1, '[]')`,
    );
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit Acme, Engineer" }),
    );
    type("Role", "Lead");
    click("Save");
    expect(
      screen.getByText("Notes must be at most 20,000 characters"),
    ).toBeInTheDocument();

    type("Notes", "x".repeat(20_000));
    click("Save");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await getCardStore().listCards()).toEqual([
      expect.objectContaining({ role: "Lead", notes: "x".repeat(20_000) }),
    ]);
  });

  it("deletes a stored card that is over a limit", async () => {
    await harness.sql(
      `INSERT INTO cards VALUES ('1', 'Acme', 'Engineer', '', '${"x".repeat(20_001)}', 'Saved', NULL, 1, '[]')`,
    );
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    click("Delete");
    await waitFor(() => expect(screen.queryByText("Acme")).toBeNull());
    expect(await getCardStore().listCards()).toEqual([]);
  });

  it("adds one card when Save is clicked twice on a slow connection", async () => {
    const send = harness.transport.addCard;
    let answer!: () => void;
    const slow = new Promise<void>((resolve) => (answer = resolve));
    const addCard = vi
      .spyOn(harness.transport, "addCard")
      .mockImplementation(async (card) => {
        await slow;
        return send(card);
      });
    render(<BoardLoader />);
    click("Add card");
    type("Company", "Acme");
    type("Role", "Engineer");
    const save = screen.getByRole("button", { name: "Save" });
    save.focus();
    // Both before the next render.
    act(() => {
      save.click();
      save.click();
    });
    // And one after it, as Enter pressed again would.
    fireEvent.submit(save.closest("form")!);

    expect(save).toHaveAttribute("aria-disabled", "true");
    expect(save).toHaveFocus();
    await act(async () => answer());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(addCard).toHaveBeenCalledTimes(1);
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("saves a new form while a cancelled form's save is still running", async () => {
    const send = harness.transport.addCard;
    let answer!: () => void;
    const slow = new Promise<void>((resolve) => (answer = resolve));
    const addCard = vi
      .spyOn(harness.transport, "addCard")
      .mockImplementationOnce(async (card) => {
        await slow;
        return send(card);
      });
    render(<BoardLoader />);
    const add = (company: string) => {
      click("Add card");
      type("Company", company);
      type("Role", "Engineer");
      click("Save");
    };
    add("Acme");
    click("Cancel");
    add("Globex");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => answer());
    expect(await screen.findByText("Acme")).toBeInTheDocument();
    expect(addCard).toHaveBeenCalledTimes(2);
  });

  // Holds the next call to `name`; the returned function lets it through, or
  // makes it fail.
  function hold(name: "addCard" | "updateCard" | "deleteCard") {
    const send = harness.transport[name] as (...a: unknown[]) => Promise<never>;
    let answer!: (fail?: boolean) => void;
    const slow = new Promise<boolean | undefined>((resolve) => (answer = resolve));
    vi.spyOn(harness.transport, name).mockImplementationOnce(
      async (...args: unknown[]) => {
        if (await slow) throw new TypeError("Failed to fetch");
        return send(...args);
      },
    );
    return (fail?: boolean) => act(async () => answer(fail));
  }

  // Lets the reads that follow a write finish.
  const settle = () => act(() => new Promise((r) => setTimeout(r, 50)));

  const fillNew = (company: string) => {
    click("Add card");
    type("Company", company);
    type("Role", "Engineer");
  };

  it("leaves a new form open when a cancelled form's save succeeds", async () => {
    const answer = hold("addCard");
    render(<BoardLoader />);
    fillNew("Acme");
    click("Save");
    click("Cancel");
    fillNew("Globex");
    await answer();

    expect(await screen.findByText("Acme")).toBeInTheDocument();
    await settle();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Company")).toHaveValue("Globex");
  });

  it("shows a cancelled form's failed save on the page, not in the new form", async () => {
    const answer = hold("addCard");
    render(<BoardLoader />);
    fillNew("Acme");
    click("Save");
    click("Cancel");
    fillNew("Globex");
    await answer(true);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Acme, Engineer: Could not save the card.");
    expect(screen.getByRole("dialog")).not.toContainElement(alert);
    // It is still there once the new form is gone.
    click("Cancel");
    expect(screen.getByRole("alert")).toHaveTextContent("Acme, Engineer");
    // And goes when the next change is started.
    click("Add card");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["succeeds", false],
    ["fails", true],
  ])("leaves a new form alone when a cancelled delete %s", async (_, fail) => {
    await seed();
    const answer = hold("deleteCard");
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    click("Delete");
    click("Cancel");
    fillNew("Globex");
    await answer(fail);
    await settle();

    const dialog = screen.getByRole("dialog");
    expect(screen.getByLabelText("Company")).toHaveValue("Globex");
    expect(within(dialog).queryByRole("alert")).toBeNull();
    if (fail) {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Acme, Engineer: Could not delete the card.",
      );
    }
  });

  it("keeps every late failure on the page", async () => {
    render(<BoardLoader />);
    const first = hold("addCard");
    fillNew("Acme");
    click("Save");
    click("Cancel");
    const second = hold("addCard");
    fillNew("Globex");
    click("Save");
    click("Cancel");
    await first(true);
    await second(true);

    const alerts = screen.getAllByRole("alert").map((a) => a.textContent);
    expect(alerts).toEqual([
      expect.stringContaining("Acme, Engineer: Could not save the card."),
      expect.stringContaining("Globex, Engineer: Could not save the card."),
    ]);
  });

  // Starts an edit that renames Acme to Initech, and cancels before the answer.
  async function cancelledEdit() {
    await seed();
    const answer = hold("updateCard");
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit Acme, Engineer" }),
    );
    type("Company", "Initech");
    click("Save");
    click("Cancel");
    return answer;
  }

  const stored = async () => (await getCardStore().listCards())[0];

  it("names a late failed edit's card as the board has it", async () => {
    const answer = await cancelledEdit();
    await answer(true);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Acme, Engineer: Could not save the card.");
    expect(alert).not.toHaveTextContent("Initech");
  });

  it("says a card changed elsewhere was not saved, by its name now", async () => {
    const answer = await cancelledEdit();
    await harness.database.store.updateCard(
      "1",
      { company: "Hooli" },
      await stored(),
    );
    await answer();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Hooli, Engineer: This card was changed elsewhere. Nothing was saved.",
      ),
    );
  });

  it("says so when a late edit's card is gone", async () => {
    const answer = await cancelledEdit();
    await harness.database.store.deleteCard("1", await stored());
    await answer();

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Acme, Engineer: This card is no longer saved.",
      ),
    );
  });

  it("says a late delete of a changed card deleted nothing", async () => {
    await seed();
    const answer = hold("deleteCard");
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    click("Delete");
    click("Cancel");
    await harness.database.store.updateCard(
      "1",
      { role: "Lead" },
      await stored(),
    );
    await answer();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Acme, Lead: This card was changed elsewhere. Nothing was deleted.",
      ),
    );
  });

  it.each([
    [
      "a CSV import",
      "CSV file",
      "Company,Role,Status,Link,Notes,Follow-up date\r\nHooli,Dev,Saved,,,\r\n",
      "Add 1 card",
    ],
    [
      "a restore",
      "Backup file",
      JSON.stringify({ app: "job-tracker", version: 2, cards: [] }),
      "Restore",
    ],
  ])("drops a late failure after %s", async (_, input, text, confirm) => {
    const answer = hold("addCard");
    render(<BoardLoader />);
    fillNew("Acme");
    click("Save");
    click("Cancel");
    await answer(true);
    await screen.findByRole("alert");

    fireEvent.change(screen.getByLabelText(input), {
      target: { files: [new File([text], "file")] },
    });
    fireEvent.click(await screen.findByRole("button", { name: confirm }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("deletes once when Delete is clicked twice on a slow connection", async () => {
    await seed();
    const answer = hold("deleteCard");
    const deleteCard = vi.mocked(harness.transport.deleteCard);
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    const confirm = screen.getByRole("button", { name: "Delete" });
    confirm.focus();
    // Both before the next render.
    act(() => {
      confirm.click();
      confirm.click();
    });

    expect(confirm).toHaveAttribute("aria-disabled", "true");
    await waitFor(() => expect(confirm).toHaveFocus());
    await answer();
    await settle();
    expect(deleteCard).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
