// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const plugin = path.join(root, "plugins/feature-workflow");
const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));

const projects: string[] = [];
afterEach(() => {
  for (const dir of projects.splice(0)) rmSync(dir, { recursive: true });
});

// Runs the plugin hook as it would run after an edit in another project.
function runHook(packageJson: object | null, file = "index.ts") {
  const dir = mkdtempSync(path.join(tmpdir(), "plugin-"));
  projects.push(dir);
  if (packageJson) {
    writeFileSync(path.join(dir, "package.json"), JSON.stringify(packageJson));
  }
  return spawnSync("bash", [path.join(plugin, "hooks/test-on-edit.sh")], {
    input: JSON.stringify({ tool_input: { file_path: path.join(dir, file) } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
    encoding: "utf8",
  });
}

const failing = { scripts: { test: "echo boom && exit 1" } };

describe("feature-workflow plugin", () => {
  it("is listed in the marketplace and has every piece", () => {
    const [entry] = json(path.join(root, ".claude-plugin/marketplace.json")).plugins;
    expect(path.join(root, entry.source)).toBe(plugin);
    expect(json(path.join(plugin, ".claude-plugin/plugin.json")).name).toBe(entry.name);
    for (const file of [
      "skills/feature-workflow/SKILL.md",
      "agents/reviewer.md",
      "hooks/hooks.json",
    ]) {
      expect(existsSync(path.join(plugin, file)), file).toBe(true);
    }
  });

  it("blocks when the project's tests fail", () => {
    const result = runHook(failing);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("boom");
  });

  it("passes when the tests pass", () => {
    expect(runHook({ scripts: { test: "exit 0" } }).status).toBe(0);
  });

  it("ignores the placeholder script that npm init writes", () => {
    const test = 'echo "Error: no test specified" && exit 1';
    expect(runHook({ scripts: { test } }).status).toBe(0);
  });

  it.each(["a.cjs", "a.cts"])("runs the tests after editing %s", (file) => {
    expect(runHook(failing, file).status).toBe(2);
  });

  it("wires the script to edits, with a time limit", () => {
    const [entry] = json(path.join(plugin, "hooks/hooks.json")).hooks.PostToolUse;
    expect(entry.matcher).toBe("Edit|Write");
    expect(entry.hooks[0].command).toBe(
      'bash "${CLAUDE_PLUGIN_ROOT}/hooks/test-on-edit.sh"',
    );
    expect(entry.hooks[0].timeout).toBe(300);
  });

  it("stays quiet without a test script or for other files", () => {
    expect(runHook(null).status).toBe(0);
    expect(runHook({ scripts: {} }).status).toBe(0);
    expect(runHook(failing, "notes.md").status).toBe(0);
  });
});
