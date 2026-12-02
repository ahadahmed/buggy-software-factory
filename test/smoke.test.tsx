import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("test setup", () => {
  it("renders a React element and matches jest-dom assertions", () => {
    render(<p>job tracker</p>);
    expect(screen.getByText("job tracker")).toBeInTheDocument();
  });
});
