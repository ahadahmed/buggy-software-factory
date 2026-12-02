// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const plugin = path.join(root, "plugins/feature-workflow");
const projectGuard = path.join(root, ".claude/hooks/reviewer-bash-guard.mjs");
const pluginGuard = path.join(plugin, "hooks/reviewer-bash-guard.mjs");
const read = (file: string) => readFileSync(file, "utf8");
const PLUGIN_AGENT = "feature-workflow:reviewer";

// The command lines exactly as Claude Code runs them.
const projectCommand = () => {
  const frontmatter = read(path.join(root, ".claude/agents/reviewer.md")).split("\n---")[0];
  return /command: '(.+)'/.exec(frontmatter)![1];
};
const pluginEntry = () =>
  JSON.parse(read(path.join(plugin, "hooks/hooks.json"))).hooks.PreToolUse[0];

let base: string;
let repo: string;
let worktree: string;
let other: string;

function git(cwd: string, ...args: string[]) {
  execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args],
    { cwd, stdio: "pipe" },
  );
}

beforeAll(() => {
  base = mkdtempSync(path.join(tmpdir(), "guard-"));
  repo = path.join(base, "main");
  worktree = path.join(base, "issue");
  other = path.join(base, "other");
  for (const dir of [repo, other]) {
    mkdirSync(path.join(dir, "sub"), { recursive: true });
    git(dir, "init", "-q");
    git(dir, "commit", "-qm", "start", "--allow-empty");
  }
  git(repo, "worktree", "add", "-q", worktree);
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

function shell(command: string, input: string, env: Record<string, string> = {}) {
  return spawnSync("sh", ["-c", command], {
    input,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

const payload = (command: unknown, extra: object = {}) =>
  JSON.stringify({ cwd: repo, tool_name: "Bash", tool_input: { command }, ...extra });

const asProject = (input: string, projectDir = root) =>
  shell(projectCommand(), input, { CLAUDE_PROJECT_DIR: projectDir });
const asPlugin = (input: string, pluginRoot = plugin) =>
  shell(pluginEntry().hooks[0].command, input, { CLAUDE_PLUGIN_ROOT: pluginRoot });

const allowed = [
  "git status",
  "git status --short --branch",
  "git status --porcelain=v1 -uall",
  "git diff",
  "git diff master...HEAD",
  "git diff origin/master...HEAD --stat",
  "git diff --cached --name-only",
  "git diff HEAD~2 HEAD^ -U10",
  "git diff master...HEAD -- app/page.tsx lib/storage",
  "git diff -- 'app/cards/[id]/page.tsx'",
  "git log",
  "git log --oneline -5",
  "git log -n 5 --stat",
  "git log -p master..HEAD",
  "git log --format='%h %an: %s'",
  "git --no-pager log --oneline",
  "git -C . status",
  "git -C sub diff",
];

const denied = [
  "",
  "ls",
  "find . -name x",
  "git",
  "git show HEAD",
  "git push",
  "git branch -D x",
  "git STATUS",
  "/usr/bin/git status",
  " git status; ls",
  "git status; ls",
  "git status && ls",
  "git status || ls",
  "git status & ls",
  "git status | cat",
  "git diff > out.txt",
  "git diff >> out.txt",
  "git diff < in.txt",
  "git diff 2>&1",
  "git status\nls",
  "git status\r",
  "git\tstatus",
  "git diff $(ls)",
  "git diff `ls`",
  "git diff $HOME",
  'git diff "$(ls)"',
  "git diff <(ls)",
  "git diff {--output=x,HEAD}",
  "git diff *",
  "git diff \\\n--stat",
  "git diff =ls",
  "git diff 'unterminated",
  "git status # note",
  "GIT_EXTERNAL_DIFF=ls git diff",
  "env git status",
  "cd sub && git status",
  "git -c core.pager=ls log",
  "git -c diff.external=ls diff",
  "git --config-env=core.pager=X log",
  "git --exec-path=. status",
  "git --git-dir=x status",
  "git --paginate log",
  "git diff --output=x",
  "git diff --output x",
  "git diff --out=x",
  "git diff '--output=x'",
  "git diff --o''utput=x",
  "git log -p --output=x",
  "git log --grep -- --output=x",
  "git diff -- --output=x",
  "git diff --ext-diff",
  "git diff --ext",
  "git log -p --ext-diff",
  "git diff --textconv",
  "git diff --no-index a b",
  "git log --show-signature",
  "git log --format=%G?",
  "git log --format=%-GS",
  "git log --format=%+GS",
  "git log --pretty='% GS'",
  "git -C ~ status",
  "git -C ~/.. status",
  "git -C sub/.. status",
  "git log --pretty=myalias",
  "git status --help",
  "git -C",
  "git -C . push",
  "git -C . -c core.pager=ls log",
  "git -C missing status",
];

describe.each([
  ["project", asProject, {}],
  ["plugin", asPlugin, { agent_type: PLUGIN_AGENT }],
] as const)("%s reviewer guard", { timeout: 20_000 }, (_, run, agent) => {
  it.each(allowed)("allows %j", (command) => {
    const result = run(payload(command, agent));
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it.each(denied)("blocks %j", (command) => {
    const result = run(payload(command, agent));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Reviewer Bash guard");
    // A guard that crashed would also exit 2, so require a real refusal.
    expect(result.stderr).not.toContain("could not check");
  });

  it("allows -C into a worktree of the same repository", () => {
    expect(run(payload(`git -C ${worktree} diff`, agent)).status).toBe(0);
  });

  it("blocks -C into another repository or outside any", () => {
    for (const dir of [other, base]) {
      expect(run(payload(`git -C ${dir} status`, agent)).status).toBe(2);
    }
    expect(run(payload(`git -C ${repo} -C ${other} status`, agent)).status).toBe(2);
  });

  it("blocks input it cannot read", () => {
    expect(run(payload(undefined, agent)).status).toBe(2);
    expect(run(`{ broken ${PLUGIN_AGENT}`).status).toBe(2);
  });

  it("blocks when the guard script is missing", () => {
    expect(run === asProject
      ? asProject(payload("git status"), base).status
      : asPlugin(payload("git status", agent), base).status).toBe(2);
  });
});

describe("plugin guard outside the reviewer", () => {
  it.each([
    ["the main session", {}],
    ["another agent", { agent_type: "general-purpose" }],
    ["a reviewer from elsewhere", { agent_type: "reviewer" }],
  ])("leaves %s alone", (_, extra) => {
    // Naming the agent in the command must not be enough to restrict it.
    for (const command of ["rm -rf build", `echo ${PLUGIN_AGENT}`]) {
      const result = asPlugin(payload(command, extra));
      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
    }
  });

  it("does not need the script for other callers", () => {
    expect(asPlugin(payload("ls"), base).status).toBe(0);
  });

  it("runs from a path with spaces", () => {
    const spaced = path.join(base, "my plugin");
    mkdirSync(path.join(spaced, "hooks"), { recursive: true });
    copyFileSync(pluginGuard, path.join(spaced, "hooks/reviewer-bash-guard.mjs"));
    const input = payload("git status", { agent_type: PLUGIN_AGENT });
    expect(asPlugin(input, spaced).status).toBe(0);
  });
});

describe("reviewer guard wiring", () => {
  it("is a Bash PreToolUse hook in the project agent, blocking on failure", () => {
    const [frontmatter] = read(path.join(root, ".claude/agents/reviewer.md")).split("\n---");
    expect(frontmatter).toMatch(/hooks:\n {2}PreToolUse:\n {4}- matcher: "Bash"\n/);
    expect(frontmatter).toContain("onFailure: block");
  });

  it("is in the plugin's hooks.json, because plugin agents ignore hooks", () => {
    expect(pluginEntry().matcher).toBe("Bash");
    const [frontmatter] = read(path.join(plugin, "agents/reviewer.md")).split("\n---");
    expect(frontmatter).not.toContain("hooks:");
  });

  // An instruction the guard refuses leaves the reviewer without that step.
  it.each([
    [".claude/agents/reviewer.md", asProject, {}],
    ["plugins/feature-workflow/agents/reviewer.md", asPlugin, { agent_type: PLUGIN_AGENT }],
  ] as const)("allows every git command that %s names", (file, run, extra) => {
    const body = read(path.join(root, file)).split("\n---").slice(1).join("\n---");
    const commands = [...body.matchAll(/`(git [^`]*)`/g)].map(([, command]) =>
      command.replaceAll("<path>", worktree).replaceAll("<default-branch>", "master"),
    );
    expect(commands).toContain(`git -C ${worktree} status`);
    expect(commands).toContain("git status --porcelain -uall");
    for (const command of commands) {
      expect(run(payload(command, extra)).status, command).toBe(0);
    }
  });

  it("keeps both copies of the guard the same", () => {
    expect(read(projectGuard)).toBe(read(pluginGuard));
  });
});
