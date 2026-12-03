import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { DragEndEvent } from "@dnd-kit/core";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { CardForm } from "@/components/card-form";
import { getCardStore, type Card } from "@/lib/storage";
import { MAX_HISTORY } from "@/lib/storage/stored-data";
import { withTestCardStore } from "@/test/card-store-harness";
import { TEST_TIME } from "@/test/test-database";

const harness = withTestCardStore();

// jsdom has no layout, so capture the drop handler and call it directly.
let drop: (event: DragEndEvent) => void;
vi.mock("@dnd-kit/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dnd-kit/core")>()),
  DndContext: (props: {
    onDragEnd: (event: DragEndEvent) => void;
    children: ReactNode;
  }) => {
    drop = props.onDragEnd;
    return props.children;
  },
}));

const card: Card = {
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
};

const T2 = "2026-12-02T10:30:00.000Z";
const T3 = "2026-12-03T11:45:00.000Z";

// The entries in the open edit dialog, as [status, time] pairs.
function shownHistory() {
  const list = within(screen.getByRole("dialog")).getByRole("list", {
    name: "Status history",
  });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => [
      item.querySelector("[data-status]")?.textContent,
      item.querySelector("time")?.getAttribute("dateTime"),
    ]);
}

const openEdit = async () => {
  fireEvent.click(
    await screen.findByRole("button", { name: "Edit Acme, Engineer" }),
  );
  return screen.getByRole("dialog", { name: "Edit card" });
};

async function moveWithMenu(status: string) {
  fireEvent.click(
    await screen.findByRole("button", { name: "Move Acme, Engineer to" }),
  );
  fireEvent.click(screen.getByRole("button", { name: status }));
  const column = screen.getByRole("region", { name: status });
  await within(column).findByText("Acme");
}

describe("CardForm history", () => {
  const history = [
    { status: "Saved" as const, at: TEST_TIME },
    { status: "Offer" as const, at: T2 },
  ];

  it("lists the entries oldest first, with their times, in a list keyboard users can reach", () => {
    render(
      <CardForm card={card} current={{ ...card, history }} onSave={() => {}} onCancel={() => {}} />,
    );
    expect(shownHistory()).toEqual([
      ["Saved", TEST_TIME],
      ["Offer", T2],
    ]);
    const list = screen.getByRole("list", { name: "Status history" });
    expect(list).toHaveAttribute("tabIndex", "0");
    // Readable text for the time, not the raw ISO value.
    expect(list.querySelector("time")?.textContent).not.toBe(TEST_TIME);
    expect(list.querySelector("time")?.textContent).not.toBe("");
  });

  it("says when a card has no recorded history", () => {
    render(<CardForm card={card} current={{ ...card, history: [] }} onSave={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole("list", { name: "Status history" })).toBeNull();
    expect(
      screen.getByText("No status changes recorded for this card yet."),
    ).toBeInTheDocument();
  });

  it("says when the history misses the move to where the card is now", () => {
    // Moved to Offer, then to Rejected by a version that records nothing.
    render(
      <CardForm
        card={card}
        current={{ ...card, status: "Rejected", history }}
        onSave={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(
      screen.getByText(
        "Moves made by an earlier version of this app were not recorded, so this history may miss some.",
      ),
    ).toBeInTheDocument();
  });

  it("gives no such note when the last entry is where the card is", () => {
    render(
      <CardForm card={card} current={{ ...card, status: "Offer", history }} onSave={() => {}} onCancel={() => {}} />,
    );
    expect(screen.queryByText(/were not recorded/)).toBeNull();
    expect(screen.queryByText(/Only the latest/)).toBeNull();
  });

  it(`says that only the latest ${MAX_HISTORY} changes are kept when it is full`, () => {
    const full = Array.from({ length: MAX_HISTORY }, () => ({ status: "Saved" as const, at: TEST_TIME }));
    render(
      <CardForm card={card} current={{ ...card, history: full }} onSave={() => {}} onCancel={() => {}} />,
    );
    expect(
      screen.getByText(`Only the latest ${MAX_HISTORY} status changes are kept.`),
    ).toBeInTheDocument();
  });

  it("shows no history when adding a card, and keeps focus on the first field", () => {
    render(<CardForm onSave={() => {}} onCancel={() => {}} />);
    expect(screen.queryByText("Status history")).toBeNull();
    expect(screen.getByLabelText("Company")).toHaveFocus();
  });

  it("does not take focus from the first field when editing", () => {
    render(
      <CardForm card={card} current={{ ...card, history }} onSave={() => {}} onCancel={() => {}} />,
    );
    expect(screen.getByLabelText("Company")).toHaveFocus();
  });

  it("wraps Tab from the last button back to the first field", () => {
    render(
      <CardForm card={card} current={{ ...card, history }} onSave={() => {}} onCancel={() => {}} />,
    );
    const save = screen.getByRole("button", { name: "Save" });
    save.focus();
    fireEvent.keyDown(save, { key: "Tab" });
    expect(screen.getByLabelText("Company")).toHaveFocus();
  });
});

describe("the board's card history", () => {
  it("shows three entries in order after a card is created and moved twice, also after a reload", async () => {
    await getCardStore().addCard(card);
    const first = render(<BoardLoader />);
    harness.database.setTime(T2);
    await moveWithMenu("Applied");
    harness.database.setTime(T3);
    await moveWithMenu("Interview");

    await openEdit();
    const expected = [
      ["Saved", TEST_TIME],
      ["Applied", T2],
      ["Interview", T3],
    ];
    expect(shownHistory()).toEqual(expected);

    first.unmount();
    render(<BoardLoader />);
    await openEdit();
    expect(shownHistory()).toEqual(expected);
  });

  it("records a move made by dragging", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    await screen.findByText("Acme");
    harness.database.setTime(T2);
    await act(async () => {
      drop({ active: { id: "1" }, over: { id: "Offer" } } as DragEndEvent);
    });
    await within(screen.getByRole("region", { name: "Offer" })).findByText("Acme");
    await openEdit();
    expect(shownHistory()).toEqual([
      ["Saved", TEST_TIME],
      ["Offer", T2],
    ]);
  });

  it("records nothing for a move that failed", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    await screen.findByText("Acme");
    harness.failWrites();
    fireEvent.click(screen.getByRole("button", { name: "Move Acme, Engineer to" }));
    fireEvent.click(screen.getByRole("button", { name: "Offer" }));
    expect(
      await screen.findByText(/Could not move the card/),
    ).toBeInTheDocument();
    vi.restoreAllMocks();

    await openEdit();
    expect(shownHistory()).toEqual([["Saved", TEST_TIME]]);
    expect((await getCardStore().listCards())[0].history).toHaveLength(1);
  });

  it("records nothing for a move refused because the card moved elsewhere", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    await screen.findByText("Acme");
    // Another browser moves it, and this board has not noticed yet.
    await harness.database.store.moveCard("1", "Applied", "Saved");
    fireEvent.click(screen.getByRole("button", { name: "Move Acme, Engineer to" }));
    fireEvent.click(screen.getByRole("button", { name: "Offer" }));
    expect(
      await screen.findByText(/This card was moved or changed elsewhere/),
    ).toBeInTheDocument();
    await openEdit();
    expect(shownHistory()).toEqual([
      ["Saved", TEST_TIME],
      ["Applied", TEST_TIME],
    ]);
  });

  it("shows no history for a card saved before it existed, then its next move", async () => {
    await harness.sql(
      "INSERT INTO cards (id, company, role, link, notes, status, follow_up_date, position) VALUES ('1', 'Acme', 'Engineer', '', '', 'Saved', NULL, 1)",
    );
    render(<BoardLoader />);
    await openEdit();
    expect(
      screen.getByText("No status changes recorded for this card yet."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    harness.database.setTime(T2);
    await moveWithMenu("Applied");
    await openEdit();
    expect(shownHistory()).toEqual([["Applied", T2]]);
  });

  it("follows a move made elsewhere while the dialog is open, keeping focus and typed text", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    await openEdit();
    const role = screen.getByLabelText("Role");
    fireEvent.change(role, { target: { value: "Lead" } });
    role.focus();

    harness.database.setTime(T2);
    await harness.elsewhere((server) => server.moveCard("1", "Offer", "Saved"));

    expect(shownHistory()).toEqual([
      ["Saved", TEST_TIME],
      ["Offer", T2],
    ]);
    expect(role).toHaveFocus();
    expect(role).toHaveValue("Lead");
  });

  it("keeps focus in the dialog when a restore elsewhere empties the focused history", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    await openEdit();
    const list = screen.getByRole("list", { name: "Status history" });
    list.focus();
    await harness.elsewhere(async (server) => {
      const plan = await server.planRestore(
        JSON.stringify({ version: 2, cards: [card] }),
      );
      await server.applyRestore(plan.text, plan.snapshot);
    });
    const empty = screen.getByText("No status changes recorded for this card yet.");
    expect(empty).toHaveFocus();
  });

  it("keeps showing the history when the open card is deleted elsewhere", async () => {
    await getCardStore().addCard(card);
    render(<BoardLoader />);
    await openEdit();
    await harness.elsewhere(async (server) => {
      const [shown] = (await server.readBoard()).cards;
      await server.deleteCard("1", shown);
    });
    expect(shownHistory()).toEqual([["Saved", TEST_TIME]]);
  });
});
