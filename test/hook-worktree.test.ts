// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const projectHook = path.join(root, ".claude/hooks/test-on-edit.sh");
const pluginHook = path.join(root, "plugins/feature-workflow/hooks/test-on-edit.sh");

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function folder() {
  const dir = mkdtempSync(path.join(tmpdir(), "hook-"));
  folders.push(dir);
  return dir;
}

function git(cwd: string, ...args: string[]) {
  execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args],
    { cwd, stdio: "pipe" },
  );
}

function writePackage(dir: string, passes: boolean) {
  mkdirSync(dir, { recursive: true });
  const test = passes ? "exit 0" : `echo broken in ${path.basename(dir)} && exit 1`;
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { test } }));
}

// A repository with a linked worktree, each with its own test result.
function repo(passes: { main: boolean; worktree: boolean }, app = "") {
  const base = folder();
  const main = path.join(base, "main");
  const worktree = path.join(base, "issue");
  writePackage(path.join(main, app), true);
  git(main, "init", "-q");
  git(main, "add", "-A");
  git(main, "commit", "-qm", "start");
  git(main, "worktree", "add", "-q", worktree);
  writePackage(path.join(main, app), passes.main);
  writePackage(path.join(worktree, app), passes.worktree);
  return { main: path.join(main, app), worktree: path.join(worktree, app) };
}

function run(hook: string, project: string, file: string) {
  return spawnSync("bash", [hook], {
    input: JSON.stringify({ tool_input: { file_path: file } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    encoding: "utf8",
  });
}

describe.each([
  ["project", projectHook],
  ["plugin", pluginHook],
])("%s test hook", (_, hook) => {
  it("blocks when the edited worktree is broken and the main checkout is not", () => {
    const { main, worktree } = repo({ main: true, worktree: false });
    const result = run(hook, main, path.join(worktree, "a.ts"));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("broken in issue");
  });

  it("passes when only the main checkout is broken", () => {
    const { main, worktree } = repo({ main: false, worktree: true });
    expect(run(hook, main, path.join(worktree, "a.ts")).status).toBe(0);
  });

  it("finds the same app folder when the project is inside the repository", () => {
    const { main, worktree } = repo({ main: true, worktree: false }, "web");
    expect(run(hook, main, path.join(worktree, "a.ts")).status).toBe(2);
  });

  it("runs the tests after editing package.json", () => {
    const { main, worktree } = repo({ main: true, worktree: false });
    expect(run(hook, main, path.join(worktree, "package.json")).status).toBe(2);
  });

  it("does not run tests for another repository or a loose file", () => {
    const { main } = repo({ main: false, worktree: true });
    const other = repo({ main: false, worktree: false });
    expect(run(hook, main, path.join(other.main, "a.ts")).status).toBe(0);
    expect(run(hook, main, path.join(folder(), "a.ts")).status).toBe(0);
  });

  it("tests the worktree after an edit in a repository nested inside it", () => {
    const { main, worktree } = repo({ main: true, worktree: false });
    const nested = path.join(worktree, "vendor");
    writePackage(nested, true);
    git(nested, "init", "-q");
    const result = run(hook, main, path.join(nested, "a.ts"));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("broken in issue");
  });

  it("works in a project without git, with spaces in the path", () => {
    const project = path.join(folder(), "my app");
    writePackage(path.join(project, "src"), true);
    writePackage(project, false);
    expect(run(hook, project, path.join(project, "src", "a.ts")).status).toBe(2);
  });

  it("blocks when package.json is not valid JSON", () => {
    const { main, worktree } = repo({ main: true, worktree: true });
    writeFileSync(path.join(worktree, "package.json"), "{ broken");
    const result = run(hook, main, path.join(worktree, "package.json"));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("not valid JSON");
  });

  it("says so when the worktree lacks the project folder", () => {
    const { main, worktree } = repo({ main: true, worktree: true }, "web");
    rmSync(worktree, { recursive: true });
    const result = run(hook, main, path.join(worktree, "..", "a.ts"));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Could not run the tests");
  });
});

it("keeps both copies of the hook the same", () => {
  expect(readFileSync(projectHook, "utf8")).toBe(readFileSync(pluginHook, "utf8"));
});
