// PreToolUse hook for Bash that limits the reviewer agent to `git status`,
// `git diff` and `git log` (git may still refresh its index). All else is refused
// with exit 2. With an agent name as argument (the plugin, whose hooks see every
// session), calls from anyone else pass untouched.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";

function block(reason) {
  process.stderr.write(
    `Reviewer Bash guard: ${reason}. Only one read-only git status, diff or log ` +
      "command is allowed (optionally git -C <path>), without chaining, pipes or " +
      "redirects. Use single quotes around special characters. " +
      "Use Read, Grep and Glob for files.\n",
  );
  process.exit(2);
}

// Splits into words only when the shell would read them literally: plain safe
// characters and single-quoted text, separated by spaces.
function words(command) {
  const part = /( +)|([A-Za-z0-9_./:@=+,~^%-]+)|'([^'\x00-\x1f\x7f]*)'/y;
  const result = [];
  let word = null;
  while (part.lastIndex < command.length) {
    const match = part.exec(command);
    if (!match) block("unsupported character or quoting");
    const [, space, plain, quoted] = match;
    if (space) {
      if (word !== null) result.push(word);
      word = null;
    } else {
      // zsh expands an unquoted leading "=" to the path of a command.
      if (word === null && plain?.startsWith("=")) block("unsupported word");
      word = (word ?? "") + (plain ?? quoted);
    }
  }
  if (word !== null) result.push(word);
  return result;
}

const diffOptions = [
  /^(-p|--patch|-s|--no-patch|--stat|--numstat|--shortstat|--summary)$/,
  /^(--name-only|--name-status|--no-color|--no-ext-diff|--no-textconv)$/,
  /^(-w|--ignore-all-space|-b|--ignore-space-change)$/,
  /^(-M|--find-renames|--no-renames|--)$/,
  /^(-U\d+|--unified=\d+|--stat=[\d,]+|--diff-filter=[A-Za-z]+)$/,
];

// Git accepts any unique prefix of a long option, so only exact names pass.
const options = {
  status: [
    /^(-s|--short|-b|--branch|--long|--porcelain|--porcelain=v[12]|--ignored|--)$/,
    /^(-u|-uno|-unormal|-uall|--untracked-files(=(no|normal|all))?)$/,
  ],
  diff: [...diffOptions, /^(--cached|--staged|--merge-base)$/],
  log: [
    ...diffOptions,
    /^(--oneline|--graph|--all|--decorate|--abbrev-commit|--reverse|--follow)$/,
    /^(--merges|--no-merges|--first-parent|-i)$/,
    /^(-n\d*|-\d+|--max-count=\d+)$/,
    /^(--author|--grep|--since|--until)=/,
    /^-[SG]/,
    // No configured aliases, and no %G, which runs gpg.
    /^--(pretty|format)=(oneline|short|medium|full|fuller|reference)$/,
    /^--(pretty|format)=(?!.*%[^A-Za-z]*G).*%/,
  ],
};

// A path outside this repository could hold a config that runs programs.
function repository(dir) {
  const env = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_WORK_TREE;
  const found = execFileSync("git", ["rev-parse", "--git-common-dir"], {
    cwd: dir,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
  return realpathSync(path.resolve(dir, found));
}

function sameRepository(dir, cwd) {
  try {
    return repository(path.resolve(cwd, dir)) === repository(cwd);
  } catch {
    return false;
  }
}

function check(command, cwd) {
  const args = words(command);
  if (args.shift() !== "git") block("not a git command");
  if (args[0] === "--no-pager") args.shift();
  if (args[0] === "-C") {
    const [, dir] = args.splice(0, 2);
    // The shell expands "~", and git follows a link before applying "..", so
    // either would make the checked folder differ from the one git uses.
    if (!dir || dir.startsWith("~") || dir.split("/").includes("..") || !sameRepository(dir, cwd)) {
      block("-C must point into this repository");
    }
  }
  const name = args.shift();
  if (!Object.hasOwn(options, name)) block("only status, diff and log are allowed");
  // Options are checked after "--" too: an option can take "--" as its value.
  for (const arg of args) {
    if (arg.startsWith("-") && !options[name].some((o) => o.test(arg))) {
      block(`option ${arg} is not allowed`);
    }
  }
}

try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const only = process.argv[2];
  if (!only || input.agent_type === only) {
    const command = input.tool_input?.command;
    if (typeof command !== "string") block("no command to check");
    check(command, input.cwd);
  }
} catch {
  block("could not check the command");
}
