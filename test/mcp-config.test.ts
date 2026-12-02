// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const config = JSON.parse(
  readFileSync(path.resolve(__dirname, "../.mcp.json"), "utf8"),
);

describe(".mcp.json", () => {
  it("pins next-devtools-mcp to an exact version", () => {
    const { args } = config.mcpServers["next-devtools"];
    const spec = args.find((arg: string) => arg.startsWith("next-devtools-mcp"));
    expect(spec).toMatch(/^next-devtools-mcp@\d+\.\d+\.\d+$/);
  });
});
