import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Board } from "@/components/board";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

withTestCardStore();


const callToAction = "Add your first card";

describe("empty states", () => {
  it("shows empty text in a column with no cards", () => {
    render(<Board cards={[]} />);
    const saved = screen.getByRole("region", { name: "Saved" });
    expect(within(saved).getByText("No cards")).toBeInTheDocument();
  });

  it("offers a first card on an empty board and opens the form", async () => {
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: callToAction }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("does not claim columns are empty before storage is read", async () => {
    render(<BoardLoader />);
    expect(screen.queryByText("No cards")).toBeNull();
    expect(await screen.findAllByText("No cards")).toHaveLength(5);
  });

  it("moves focus to Add card after the first card is saved", async () => {
    render(<BoardLoader />);
    const first = await screen.findByRole("button", { name: callToAction });
    first.focus();
    fireEvent.click(first);
    for (const label of ["Company", "Role"]) {
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: "x" },
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add card" })).toHaveFocus(),
    );
  });

  // jsdom has no layout, so this only guards the snap classes.
  it("snaps columns on small screens", () => {
    render(<Board cards={[]} />);
    const column = screen.getByRole("region", { name: "Saved" });
    expect(column).toHaveClass("snap-start");
    expect(column.parentElement).toHaveClass(
      "overflow-x-auto",
      "snap-x",
      "snap-mandatory",
      "sm:snap-none",
    );
  });

  it("hides the call to action once there is a card", async () => {
    await getCardStore().addCard({
      id: "1",
      company: "Acme",
      role: "Engineer",
      link: "",
      notes: "",
      status: "Saved",
    });
    render(<BoardLoader />);
    // Not shown while cards are still loading.
    expect(screen.queryByRole("button", { name: callToAction })).toBeNull();
    await screen.findByText("Acme");
    expect(screen.queryByRole("button", { name: callToAction })).toBeNull();
  });
});
