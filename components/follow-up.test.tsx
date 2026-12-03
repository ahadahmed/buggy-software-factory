import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Board } from "@/components/board";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

withTestCardStore();

afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
});

const card = (fields: Partial<Card>): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Applied",
  ...fields,
});

describe("follow-up date", () => {
  it("shows the date, with a badge once it has passed", () => {
    const { rerender } = render(
      <Board cards={[card({ followUpDate: "2026-06-14" })]} today="2026-06-15" />,
    );
    expect(screen.getByText("Follow up 2026-06-14")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();

    rerender(
      <Board cards={[card({ followUpDate: "2026-06-14" })]} today="2026-06-14" />,
    );
    expect(screen.queryByText("Overdue")).toBeNull();
  });

  it("gets its badge when a tab left open past midnight is shown again", async () => {
    // Only the clock is faked, so that findBy still works.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 5, 14, 23, 59));
    await getCardStore().addCard(card({ followUpDate: "2026-06-14" }));
    render(<BoardLoader />);
    const edit = await screen.findByRole("button", {
      name: "Edit Acme, Engineer",
    });
    edit.focus();
    expect(screen.queryByText("Overdue")).toBeNull();

    vi.setSystemTime(new Date(2026, 5, 15, 0, 1));
    expect(document.visibilityState).toBe("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(screen.getByText("Overdue")).toBeInTheDocument();
    expect(edit).toHaveFocus();
  });

  it("is saved from the form, kept on edit, and can be cleared", async () => {
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add your first card" }),
    );
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type("Company", "Acme");
    type("Role", "Engineer");
    type("Follow-up date", "2000-01-01");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Overdue")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Edit Acme, Engineer" }),
    );
    expect(screen.getByLabelText("Follow-up date")).toHaveValue("2000-01-01");
    type("Follow-up date", "");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect.poll(() => screen.queryByText("Overdue")).toBeNull();
    expect((await getCardStore().listCards())[0].followUpDate).toBeUndefined();
  });

  it("does not save a half-typed date, which reads as empty", async () => {
    await getCardStore().addCard(card({ followUpDate: "2026-06-14" }));
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit Acme, Engineer" }),
    );
    const input = screen.getByLabelText("Follow-up date");
    fireEvent.change(input, { target: { value: "" } });
    // jsdom never reports badInput, which a browser does for 31 February.
    Object.defineProperty(input, "validity", { value: { badInput: true } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Enter a valid date")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect((await getCardStore().listCards())[0].followUpDate).toBe(
      "2026-06-14",
    );
  });
});
