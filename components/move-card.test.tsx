import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropMove } from "@/components/board";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));
afterEach(() => {
  query = "";
});


const card: Card = {
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
};

describe("dropMove", () => {
  it("returns the move when a card is dropped on another column", () => {
    expect(dropMove([card], "1", "Offer")).toEqual({
      id: "1",
      status: "Offer",
    });
  });

  it.each([
    ["its own column", "1", "Saved"],
    ["nothing", "1", undefined],
    ["an unknown target", "1", "Nope"],
    ["with an unknown card", "2", "Offer"],
  ])("ignores a drop on %s", (_, id, over) => {
    expect(dropMove([card], id, over)).toBeNull();
  });
});

describe("Move to menu", () => {
  const menuName = "Move Acme, Engineer to";

  const openMenu = async () => {
    const toggle = await screen.findByRole("button", { name: menuName });
    fireEvent.click(toggle);
    return toggle;
  };

  it("lists only the other columns, and moves nothing by opening", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    const toggle = await openMenu();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const options = within(screen.getByRole("group", { name: menuName }))
      .getAllByRole("button")
      .map((o) => o.textContent);
    expect(options).toEqual(["Applied", "Interview", "Offer", "Rejected"]);
    expect(((await getCardStore().listCards()).find((c) => c.id === "1"))?.status).toBe("Saved");
  });

  it("closes on Escape and returns focus to the toggle", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    const toggle = await openMenu();
    fireEvent.keyDown(screen.getByRole("button", { name: "Offer" }), {
      key: "Escape",
    });
    expect(screen.queryByRole("group", { name: menuName })).toBeNull();
    expect(toggle).toHaveFocus();
  });

  it("moves the card, keeps focus on it, and survives a remount", async () => {
    await getCardStore().addCard(card);
    const spy = vi.spyOn(getCardStore(), "moveCard");
    const first = render(<BoardLoader />);
    await openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Interview" }));
    const interview = screen.getByRole("region", { name: "Interview" });
    expect(await within(interview).findByText("Acme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: menuName })).toHaveFocus();
    expect(spy).toHaveBeenCalledWith("1", "Interview", "Saved");
    spy.mockRestore();

    first.unmount();
    render(<BoardLoader />);
    const again = screen.getByRole("region", { name: "Interview" });
    expect(await within(again).findByText("Acme")).toBeInTheDocument();
  });

  it("gives each card a drag handle", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    expect(
      await screen.findByRole("button", { name: "Drag Acme, Engineer" }),
    ).toBeInTheDocument();
  });
});

describe("a slow move", () => {
  // Holds the first move; the returned function lets it through, or makes it
  // fail.
  function hold() {
    const send = harness.transport.moveCard;
    let answer!: (fail?: boolean) => void;
    const slow = new Promise<boolean | undefined>((resolve) => (answer = resolve));
    const spy = vi
      .spyOn(harness.transport, "moveCard")
      .mockImplementationOnce(async (...args) => {
        if (await slow) throw new TypeError("Failed to fetch");
        return send(...args);
      });
    return {
      spy,
      answer: async (fail?: boolean) => {
        await act(async () => answer(fail));
        // Lets the reads that follow the write finish.
        await act(() => new Promise((r) => setTimeout(r, 50)));
      },
    };
  }

  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));

  async function renderCards(...cards: Card[]) {
    for (const each of cards) await getCardStore().addCard(each);
    render(<BoardLoader />);
    await screen.findByText(cards[0].company);
  }

  const openMenu = (company = "Acme") => click(`Move ${company}, Engineer to`);

  const status = async (id = "1") =>
    (await getCardStore().listCards()).find((c) => c.id === id)?.status;

  const fillNew = () => {
    click("Add card");
    fireEvent.change(screen.getByLabelText("Company"), {
      target: { value: "Globex" },
    });
  };

  it.each([
    ["the same column", "Applied"],
    ["another column", "Offer"],
  ])("sends one move for a second click on %s", async (_, second) => {
    await renderCards(card);
    const { spy, answer } = hold();
    openMenu();
    const first = screen.getByRole("button", { name: "Applied" });
    const other = screen.getByRole("button", { name: second });
    other.focus();
    // Both before the next render.
    act(() => {
      first.click();
      other.click();
    });
    fireEvent.click(other);

    expect(other).toHaveAttribute("aria-disabled", "true");
    await waitFor(() => expect(other).toHaveFocus());
    await answer();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(await status()).toBe("Applied");
  });

  it("does not hold up a move of another card, and can move again after", async () => {
    await renderCards(card, { ...card, id: "2", company: "Initech" });
    const { spy, answer } = hold();
    openMenu();
    click("Applied");
    openMenu("Initech");
    // Acme's menu is still open, so take Initech's button.
    fireEvent.click(
      within(
        screen.getByRole("group", { name: "Move Initech, Engineer to" }),
      ).getByRole("button", { name: "Offer" }),
    );
    await answer();
    expect(await status("2")).toBe("Offer");

    openMenu();
    click("Rejected");
    await waitFor(async () => expect(await status()).toBe("Rejected"));
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("can be tried again after it fails", async () => {
    await renderCards(card);
    const { answer } = hold();
    openMenu();
    click("Applied");
    await answer(true);
    click("Applied");
    await waitFor(async () => expect(await status()).toBe("Applied"));
  });

  it("names the card on the page when it fails under a newer dialog", async () => {
    await renderCards(card);
    const { answer } = hold();
    openMenu();
    click("Applied");
    fillNew();
    await answer(true);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Acme, Engineer: Could not move the card.");
    expect(screen.getByRole("dialog")).not.toContainElement(alert);
  });

  it("drops a late failure when the same card is moved again", async () => {
    await renderCards(card);
    const { answer } = hold();
    openMenu();
    click("Applied");
    fillNew();
    await answer(true);
    click("Cancel");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    click("Applied");

    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(async () => expect(await status()).toBe("Applied"));
  });

  const second = { ...card, id: "2", company: "Initech" };

  // Opens Acme's or Initech's menu and picks a column from it.
  const moveTo = (company: string, column: string) => {
    const name = `Move ${company}, Engineer to`;
    if (!screen.queryByRole("group", { name })) openMenu(company);
    const target = within(screen.getByRole("group", { name })).getByRole(
      "button",
      { name: column },
    );
    fireEvent.click(target);
  };

  it.each([
    [
      "CSV import",
      "CSV file",
      "Company,Role,Status,Link,Notes,Follow-up date\r\nHooli,Dev,Saved,,,\r\n",
      "Import CSV",
    ],
    [
      "restore",
      "Backup file",
      JSON.stringify({ app: "job-tracker", version: 2, cards: [] }),
      "Restore backup",
    ],
  ])(
    "names the card when a move fails under the %s dialog",
    async (_, input, text, trigger) => {
      await renderCards(card);
      const { answer } = hold();
      openMenu();
      click("Applied");
      screen.getByRole("button", { name: trigger }).focus();
      fireEvent.change(screen.getByLabelText(input), {
        target: { files: [new File([text], "file")] },
      });
      const dialog = await screen.findByRole("alertdialog");
      await answer(true);

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("Acme, Engineer: Could not move the card.");
      expect(dialog).not.toContainElement(alert);
      await waitFor(() =>
        expect(dialog).toContainElement(document.activeElement as HTMLElement),
      );
      click("Cancel");
      expect(screen.getByRole("alert")).toHaveTextContent("Acme, Engineer");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: trigger })).toHaveFocus(),
      );
    },
  );

  it("keeps a failed move's message when another card is moved", async () => {
    await renderCards(card, second);
    const { answer } = hold();
    moveTo("Acme", "Applied");
    await answer(true);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Acme, Engineer: Could not move the card.",
    );
    moveTo("Initech", "Offer");

    await waitFor(async () => expect(await status("2")).toBe("Offer"));
    expect(screen.getByRole("alert")).toHaveTextContent("Acme, Engineer");
  });

  it("shows both of two moves that fail", async () => {
    await renderCards(card, second);
    const one = hold();
    moveTo("Acme", "Applied");
    const two = hold();
    moveTo("Initech", "Offer");
    await one.answer(true);
    await two.answer(true);

    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      expect.stringContaining("Acme, Engineer: Could not move the card."),
      expect.stringContaining("Initech, Engineer: Could not move the card."),
    ]);
  });

  it("says a card is moving until its move is answered", async () => {
    await renderCards(card, second);
    const { answer } = hold();
    const toggle = () =>
      screen.getByRole("button", { name: "Move Acme, Engineer to" });
    const handle = () =>
      screen.getByRole("button", { name: "Drag Acme, Engineer" });
    const progress = screen.getByRole("status", { name: "Move progress" });
    expect(progress).toBeEmptyDOMElement();
    moveTo("Acme", "Applied");

    expect(progress).toHaveTextContent("Moving Acme, Engineer");
    expect(toggle()).toHaveAccessibleDescription("Moving…");
    expect(handle()).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("button", { name: "Move Initech, Engineer to" }),
    ).not.toHaveAccessibleDescription();
    await answer();

    await waitFor(() => expect(progress).toBeEmptyDOMElement());
    expect(screen.queryByText("Moving…")).toBeNull();
    expect(toggle()).not.toHaveAccessibleDescription();
    expect(handle()).toHaveAttribute("aria-disabled", "false");
  });

  it("keeps a late failure about another card when a card is moved", async () => {
    await renderCards(card, second);
    const { answer } = hold();
    moveTo("Acme", "Applied");
    fillNew();
    await answer(true);
    click("Cancel");
    moveTo("Initech", "Offer");

    await waitFor(async () => expect(await status("2")).toBe("Offer"));
    expect(screen.getByRole("alert")).toHaveTextContent("Acme, Engineer");
  });

  it("keeps a late failed edit when the same card is moved", async () => {
    await renderCards(card);
    vi.spyOn(harness.transport, "updateCard").mockImplementationOnce(
      async () => {
        await new Promise((r) => setTimeout(r, 20));
        throw new TypeError("Failed to fetch");
      },
    );
    click("Edit Acme, Engineer");
    fireEvent.change(screen.getByLabelText("Role"), {
      target: { value: "Lead" },
    });
    click("Save");
    click("Cancel");
    await screen.findByRole("alert");
    moveTo("Acme", "Offer");

    await waitFor(async () => expect(await status()).toBe("Offer"));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save");
  });

  it("holds a card until its move is on the board, past a later read", async () => {
    await renderCards(card, second);
    const spy = vi.spyOn(harness.transport, "moveCard");
    const read = harness.transport.readBoard;
    const release: (() => void)[] = [];
    const heldRead = async () => {
      await new Promise<void>((resolve) => release.push(resolve));
      return read();
    };
    vi.spyOn(harness.transport, "readBoard")
      .mockImplementationOnce(heldRead)
      .mockImplementationOnce(heldRead);
    const settle = () => act(() => new Promise((r) => setTimeout(r, 50)));
    moveTo("Acme", "Applied");
    await waitFor(() => expect(release).toHaveLength(1));
    moveTo("Initech", "Offer");
    await waitFor(() => expect(release).toHaveLength(2));
    // Acme's read answers, but Initech's later one has taken its place.
    release[0]();
    await settle();
    moveTo("Acme", "Rejected");
    await settle();

    expect(spy).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    release[1]();
    const applied = screen.getByRole("region", { name: "Applied" });
    expect(await within(applied).findByText("Acme")).toBeInTheDocument();
    // Free again once the board shows it.
    await settle();
    moveTo("Acme", "Rejected");
    await waitFor(async () => expect(await status()).toBe("Rejected"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["into a hidden column", "status=saved"],
    ["into a shown column", ""],
  ])("keeps focus in an open dialog after a move %s", async (_, search) => {
    query = search;
    await renderCards(card);
    const { answer } = hold();
    openMenu();
    click("Applied");
    fillNew();
    const field = screen.getByLabelText("Role");
    field.focus();
    await answer();

    expect(await status()).toBe("Applied");
    await waitFor(() => expect(field).toHaveFocus());
  });

  it("keeps focus in the restore dialog", async () => {
    await renderCards(card);
    const { answer } = hold();
    openMenu();
    click("Applied");
    fireEvent.change(screen.getByLabelText("Backup file"), {
      target: {
        files: [
          new File(
            [JSON.stringify({ app: "job-tracker", version: 2, cards: [] })],
            "backup.json",
          ),
        ],
      },
    });
    const dialog = await screen.findByRole("alertdialog");
    await answer();

    await waitFor(() =>
      expect(dialog).toContainElement(document.activeElement as HTMLElement),
    );
  });
});
