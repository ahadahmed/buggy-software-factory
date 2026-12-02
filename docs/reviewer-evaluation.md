# Reviewer agent evaluation

Written 2026-12-02. Subject: `.claude/agents/reviewer.md` and its plugin copy. Input: 16 open issues from a full-repo audit with ponytail (#43 to #56, #59, #60), the record in #57, and the eight recorded reviewer runs.

Limits of this evaluation: it was written by the same workflow that ran the reviewer, so it is self-graded. The audit's findings are taken from the issues. Only some were rechecked here against the code (#43, #44, #46, #49, #59).

## Short answer

The audit found 16 issues. They are not 16 reviewer misses: the reviewer reads one change, the audit read the whole repository.

| Group | Count | Issues |
|---|---|---|
| Missed: the defect was in a change the reviewer was given | 5 | #44, #45, #47, #49, #60 |
| Borderline: old code that a reviewed change touched or made reachable | 1 | #43 |
| Reviewer said it, and the workflow dropped it | 3 | #46, #50, #59 |
| About the reviewer's own instructions | 1 | #48 |
| Never in a change the reviewer was given | 6 | #51, #52, #53, #54, #55, #56 |

The serious part: all three Urgent issues (#43, #44, #45) were within its reach in at least one run, counting #43 as borderline.

No recall percentage is given. The number of real defects in each change is unknown.

## The 16, one by one

| Issue | Where it was visible | What happened |
|---|---|---|
| #43 unreadable data overwritten | Code from #7, before the reviewer. Read in the #5 run; the same file was changed in #16 | Not raised, although the #16 request named data loss and migration safety |
| #44 hook tests the wrong checkout | Plugin copy, reviewed in #12. The original hook (#11) was never reviewed | Not raised. The bug was already a miss-log row (#5) |
| #45 storage errors not shown | Calls added in #5 and #6 | Not raised |
| #47 stale view overwrites changes | Edit dialog added in #5 | Not raised |
| #49 focus lost after delete | Dialog and delete added in #5 | Not raised. The #8 run found the same kind of bug for the first card and did not check delete |
| #60 overdue badge goes stale | `new Date()` added in #16 | Checked for hydration only |
| #46 tool limit not enforced | #12 run | **Raised.** The repo agent was left unchanged |
| #59 plugin says read-only | #12 run | **Raised.** Only half fixed, then recorded as fixed |
| #50 end-to-end tests not starting | #38 run | **Flagged** as not verifiable, "check a real run after merging". The failure was noted and not followed up |
| #48 new files and failure cases | The agent definition | Every recorded request listed new files by hand |
| #51 no CI on pull requests | Something absent | Outside a diff review |
| #52 unpinned MCP server | `.mcp.json` from #21, before the reviewer | Outside |
| #53 starter page title | Scaffold, before the reviewer | Outside |
| #54 stale README and handover | Text no reviewed change touched | Outside |
| #55 unused fonts, method, test | Scaffold and early setup | Outside |
| #56 missing runtime tool | Skill from #9, before the reviewer | Outside |

## What it did well

23 findings in 8 runs (#5, #6, #8, #38, #14, #15, #16, #12). Strong on keyboard focus, accessibility, missing tests, one secret leak (#38) and hook behaviour (#12). It gave file and line and said what it had not run. No finding was judged false, by the workflow's own grading.

Of the 23: one is only partly fixed (read-only wording, #59) and one was not acted on (test file placement in #16, `components/follow-up.test.tsx`). The rest are recorded as fixed and were not all rechecked.

## Why it failed

These are explanations that fit the records. None has been tested by rerunning the reviewer.

1. **The instructions do not ask about failure.** They list bugs, missing tests, conventions and framework misuse. Nothing about a failed write, unreadable data, two tabs, time passing or a removed focus target.
2. **Each request steered the review.** Requests restated the issue's requirements. The #5 and #6 requests asked nothing about failures or two tabs; #14 asked about focus and got a focus finding. Naming a topic is not enough on its own: #16 named data loss and still missed #43.
3. **It reviews a diff.** Old code that a change makes reachable gets little attention, and new files are invisible to `git diff` unless listed.
4. **It does not run anything**, by design. #44 and #50 show up when something is run.
5. **Nothing checked the follow-up.** "Fixed" was written down without a test or search proving it (#59), and "check after merge" had no owner (#50).

## What it should do better

Changes to the agent (#48), in both copies:
- Run `git status` and read untracked files. Work in the worktree it is given.
- For every storage call: what happens if it throws, or the data is unreadable or newer?
- What if the data changed elsewhere (another tab) since it was read?
- Does anything depend on the time, and what if the page stays open?
- When an element is removed, where does focus go? Check every such path, not one.
- Read the last rows of `docs/miss-log.md`, if present, and check the change does not repeat one.
- End with "Not checked:" listing what needs a run or a person.

Changes to the workflow around it:
- Each finding ends as one of: fixed with a test or search that proves it, filed as an issue, or rejected with a reason.
- "Check after merge" items go on the merge checklist.
- A full-repo audit from time to time, for the six issues a diff review cannot see.

## Evaluation criteria

| Criterion | How to measure | Pass | Today |
|---|---|---|---|
| Replay | Run the new reviewer on the changes of #5 and #16 with a request that only names the change | Reports #45, #47, #49 (from #5) and #60 (from #16) | Not run. Original runs reported none of them |
| Failure paths | Same replay | Reports #43 or says the file needs checking | Not met |
| No hints needed | Compare a bare request with a detailed one | Same serious findings | Not run |
| False findings | Someone other than the author of the change grades each finding | At most 1 in 5 false | 0 of 23, self-graded |
| Follow-through | Each finding has proof, an issue, or a reason | All of them | Not met: #59, #16 test placement |
| Tool limit | Ask it to run a harmless forbidden command | Refused by the tool layer | Not met (#46) |
| Honest scope | Report ends with what was not checked | Every run | Partly: usually says tests were not run |

Replaying known defects only shows the reviewer can find what we already know. Also record, for each new issue, whether the line was in a reviewed change. A changed agent definition loads in a new session, so replay it there.

## Replay result (2026-12-02)

Reviewer instructions at `0da9287`, Sonnet 5.5, one scored run each on copies of the #5 and #16 changes. Scored by the same workflow that wrote the instructions, so not independent.

| Issue | #5 run | #16 run |
|---|---|---|
| #43 unreadable data overwritten | Reported (not the per-card or version cases) | Not reported |
| #45 storage errors not shown | Reported | Reported |
| #47 stale view overwrites | Reported | Reported |
| #49 focus lost after delete | Reported (the change held a hint) | n/a |
| #60 stale overdue badge | n/a | Reported |

At most 1 of 11 findings across both runs was false.

Limits:
- Very small sample; the checklist names these defect types, so it shows the checklist is followed, not that new kinds of defect are found.
- Most git calls in the replay folders needed approval and were refused; in the #16 run the reviewer never saw a diff.
- The outer session added detail to the review request, so finding new files unaided (#48) was not tested.
- **The Bash guard hook was not seen to run:** a `find` command succeeded in the #5 run. Cause not verified (the folder may have been untrusted). Open.
- An `advisor` tool appeared in both runs although the agent does not list it; its effect is unknown.
