# Fix plan for the audit issues

Written 2026-12-02. Order follows the priority and effort table the user set. Background: [reviewer-evaluation.md](reviewer-evaluation.md). One issue per branch and pull request.

| Order | Issue | Priority / effort | Note |
|---|---|---|---|
| 1 | #44 hook tests the wrong checkout | Urgent / Low | **Done** (PR #62). Older git versions not run |
| 2 | #45 storage errors not shown | Urgent / Medium | **Done** (PR #63). #43 can reuse the error message |
| 3 | #43 unreadable data overwritten | Urgent / Medium | **Done**. No in-app way to recover unreadable data |
| 4 | #51 CI on pull requests | High / Low | **Done**: workflow added; required on `master` through the ruleset |
| 5 | #49 focus after delete | High / Low | **Done** |
| 6 | #52 pin next-devtools | High / Low | **Done**: pinned to 0.4.2. The server was not started at that version |
| 7 | #47 stale view overwrites | High / Medium | **Done** |
| 8 | #46 reviewer tool limit | High / Medium | **Done**: Bash restricted by a hook. Seen refusing live headless; untrusted folders and a marketplace install not tried |
| 9 | #48 reviewer instructions | Medium / Low | **Done**. Not yet replayed on the #5 and #16 changes |
| 10 | #59 plugin wording | Medium / Low | **Done** in the same pull request as #48 |
| 11 | #56 runtime check tool | Medium / Low | **Done**: step 6 uses the browser tests |
| 12 | #50 tests after deployment | Medium / Medium | **Done**: fixed by turning on `repository_dispatch` events in Vercel (user). No code change |
| 13 | #53 page title | Low / Low | **Done** |
| 14 | #60 stale overdue badge | Low / Low | **Done**: refreshes when the tab becomes visible. A tab left visible over midnight is not covered |
| 15 | #55 cleanups | Low / Low | **Done**: removed the mono font, `getCard` and the smoke test. Geist stays: the page uses it |
| 16 | #54 README and handover | Low / Low | **Done**: describes `master` at PR #75. The unverified items are listed in the handover |

Update this table in each issue's pull request.

Dependencies:
- #45, #47, #49 and #60 edit `components/board-loader.tsx`: do them one after another.
- Reviewer and hook changes apply to `.claude/` and `plugins/feature-workflow/`.
- #46: removing Bash would stop the agent running `git status`, which #48 needs; the caller would then have to pass the diff and the new files. A hook that restricts Bash keeps that, if it can be made to work in both copies (not checked).
- Until #48 is merged, ask the reviewer about failed writes and two tabs in each request, starting with #45, #43 and #47.
- #17 (Turso) is better after #43, #45 and #47, so the same problems are not carried over.
