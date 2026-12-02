import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { dropMove } from "@/components/board";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

withTestCardStore();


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
