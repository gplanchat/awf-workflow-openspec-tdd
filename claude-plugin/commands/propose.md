---
description: Propose an OpenSpec change through the flow-propose workflow (worktree, drafting agent, gates, commit)
argument-hint: <change> [description]
allowed-tools: Bash(awf run openspec-tdd/flow-propose:*), Bash(cat:*), Bash(ls:*), Bash(awf run openspec-tdd/flow-review:*), Bash(awf resume:*), Read
---

Propose a new OpenSpec change: `flow-propose` creates the worktree, runs the drafting agent, passes the gates (scope, strict validation, deltas, Definition of Done, manual tasks) and commits. The EGM review of the change follows.

**Input**: `$ARGUMENTS`, the name of the change in kebab-case, then an optional description that goes to the drafting agent.
Without a description, the concepts brief that `/flow:brainstorm <change>` wrote to `.awf/briefs/<change>.md` of the
main worktree takes its place.

**Steps**

1. Check that the input gives a change name in kebab-case that starts with its type and a hyphen: `build`, `chore`,
   `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `spike`, `style` or `test` (for example
   `fix-export-timeout`). The type names the code branch (`fix/export-timeout`) and the commits. If the name is missing,
   stop and ask for it; if it has no type, ask which type applies. Invent no name.

2. Run the workflow from the root of the repository, with no other step:

   ```bash
   awf run openspec-tdd/flow-propose --input change=<change> [--input request="<description>"]
   ```

   With the brief, read from the main worktree, also on the second run inside `.worktrees/propose-<change>`:
   `--input request="$(cat "$(git worktree list --porcelain | sed -n '1s/^worktree //p')/.awf/briefs/<change>.md")"`.

3. If the workflow fails and its output contains "The worktree ... is ready. Run again", it has just
   created `.worktrees/propose-<change>` (branch `docs/propose-<change>`) and stopped. Run the same command once more in the directory it names.

4. Give the report: read `.awf/status/flow-propose.json` (in the worktree when the workflow runs there) and show the command, the
   change, the phase reached, the number of attempts, the waived gates and the status. For each waived gate, quote
   its "Gate ... waived" line from `.awf/status/flow-gate.log`: it names who granted the waiver, until when, and where.

5. If the workflow fails, show the failed phase and the path of the report, without retrying:
   - `input`: an input is invalid; quote the message of the script;
   - `agent`: the agent failed before the gates, or a decision is missing. When `.awf/status/missing-decision.md`
     exists where the workflow ran, quote it, ask the user its question, and give the command to run again in that
     folder with the answer added to the request;
   - `gate`: a gate fails; quote the gates of `.awf/status/flow-gate.failed` and the output of `.awf/status/flow-gate.log`;
   - `commit`: the commit of the workflow failed.

6. When the workflow succeeds, review the change with EGM: read `${CLAUDE_PLUGIN_ROOT}/commands/review.md` and follow
   its steps 2 to 5.

**Guardrails**
- Run no step other than `awf run`, the resume line of the review and reading the reports.
- Fix nothing yourself: no file, no commit, no waiver. To waive a gate, point to `/flow:waive`.
- The exit code of `awf` alone does not tell the phase: read the report.
