import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Dialog } from "@/components/dialog";

const renderDialog = () =>
  render(
    <Dialog title="T" onClose={() => {}}>
      <button type="button">First</button>
      <button type="button">Last</button>
    </Dialog>,
  );

const button = (name: string) => screen.getByRole("button", { name });
const tab = (shiftKey = false) =>
  fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey });

describe("Dialog focus", () => {
  it("wraps Tab and Shift+Tab inside the dialog", () => {
    renderDialog();
    expect(button("First")).toHaveFocus();
    tab(true);
    expect(button("Last")).toHaveFocus();
    tab();
    expect(button("First")).toHaveFocus();
  });

  it("keeps Shift+Tab inside when the panel itself has focus", () => {
    renderDialog();
    screen.getByRole("dialog").focus();
    tab(true);
    expect(button("Last")).toHaveFocus();
  });

  it("does not let a backdrop press take focus", () => {
    renderDialog();
    const backdrop = screen.getByRole("dialog").parentElement!;
    // fireEvent returns false when the default action was prevented.
    expect(fireEvent.mouseDown(backdrop)).toBe(false);
    expect(fireEvent.mouseDown(button("Last"))).toBe(true);
  });

  it("returns focus to the opener when it closes", () => {
    const opener = document.body.appendChild(document.createElement("button"));
    opener.focus();
    const { unmount } = renderDialog();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
