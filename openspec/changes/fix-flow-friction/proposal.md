# Proposal

## Why

Using the pack on the project lego-city, with the plugin flow 0.7.3 then 0.14.1, showed five defects. Each one cost
workflow runs or manual steps.

1. **A missing decision ends as a gate failure.** When the brief contradicts a decision already taken, or leaves a
   structuring choice open, the drafting agent of `flow-propose` or `flow-update` writes nothing. The workflow runs the
   gates anyway, fails, and starts two more attempts that reach the same conclusion. The report says phase `gate`,
   3 attempts, and does not name the decision.
2. **The proposal branch stays behind `main`.** `flow.sh init` reuses the worktree `.worktrees/propose-<change>` or the
   branch `docs/propose-<change>` as it is. One change was drafted three commits behind `main`: its links to a change
   archived in the meantime were broken, and the review raised four Majors. After `/flow:accept`, the same limitation
   requires deleting the branch by hand before `/flow:sync` and `/flow:archive`.
3. **`/flow:setup` rejects a pack kept global on purpose.** The check always asks to install the pack in the project. A
   copy was installed there by mistake, then removed.
4. **A task box in the middle of a line passes the gates.** The tools read a box at the start of a line only. Task 3.5,
   written after other text on its line, did not exist for them, and five Majors of the review reported it.
5. **A new review erases the files of the previous resolution.** `egm-review.sh init` deletes the folder
   `.awf/status/egm/`, where the classification report of the EGM skill `egm-resolve` and the list of approved fixes
   had been saved.

## Goals

- A missing decision stops the drafting after one agent step, and the message of the workflow gives the decision and the
  question to answer.
- `flow-propose`, `flow-update`, `flow-resolve`, `flow-sync` or `flow-archive`, started from the root of the repository,
  works on a proposal branch that holds the latest `main`, without deleting any branch by hand.
- A project states that it uses the global pack, and the check of `/flow:setup` accepts it.
- `flow-propose` and `flow-update` fail when a line of `tasks.md` holds a box that the tools do not read as a task, a
  slice or a criterion, and give the line numbers and the expected form.
- A new review keeps the files it did not write.

## Non-goals

- Changing the review rounds of `flow-review`: a later change covers them.
- Reporting a missing decision from the fix agent, which works on gate failures, or from `flow-sync`.
- Fetching `main` from a remote: the update reads the local base branch.
- Updating the proposal branch in a Susan run (`NEXUS_AGENT_RUN_ID` set), or when a workflow starts inside the worktree.
- Changing `flow-accept`: it already merges the proposal branch into `main` and stops on a conflict.
- Merging the commits of `/flow:sync` and `/flow:archive` into `main`: that step stays manual.

## What Changes

- The drafting agent reports a missing decision in `.awf/status/missing-decision.md`. `flow-propose` and `flow-update`
  then stop before the gates, with phase `agent` in the report and the content of the file in their message. A Susan run
  stops in the same way, and its message asks for a new run, since the clone is discarded.
- The skill `openspec-update-change` no longer waits for a user inside `flow-update`: the decision file replaces its
  questions.
- `flow.sh init` brings the proposal branch up to date with the base branch, for every workflow that calls it except
  `flow-accept`: fast-forward when the branch is already merged, merge otherwise. When the branch is behind, it first
  commits the `egm-review.json` and `egm-review.md` that `flow-review` leaves uncommitted, and stops on any other
  uncommitted file. It also stops on a conflict, after aborting the merge.
- The message of a workflow that stops in `init` gives the reason, which awf does not show by default.
- The line `pack: global` in `.awf/commands.yaml` makes the check of `/flow:setup` accept the global pack; an older
  global pack is still reported. The message about a pack outside the project names that line.
- `flow-gate` gains the gate `boxes`, for `flow-propose` and `flow-update` only.
- `egm-review.sh init` removes only the files that the review writes, and the review reads only the answers of its
  reviewers in that folder.
- The README documents the five points. Release: pack and plugin flow 0.14.2.

## Capabilities

### New Capabilities

- `proposal-branch`: how the workflows on a proposal open the branch `docs/propose-<change>`, and which ones keep it up to
  date with the base branch.
- `pack-setup`: what the check of `/flow:setup` requires of the installed pack, in the project or global.

### Modified Capabilities

- `change-drafting`: the report of a missing decision, and the gate on task boxes that the tools do not read.
- `egm-review`: the files that a new review removes and reads in `.awf/status/egm/`.

## Impact

- Scripts: `scripts/flow.sh`, `scripts/openspec-tasks.mts`, `scripts/egm-review.sh`, `claude-plugin/scripts/setup.sh`,
  and the header comment of `scripts/commands.sh`.
- Workflows: `flow-propose`, `flow-update`, `flow-gate`, and the messages of `flow-resolve`, `flow-sync` and
  `flow-archive`.
- Prompt and skills: `prompts/flow-agent.md`, `skills/openspec-writer`, `skills/openspec-propose`,
  `skills/openspec-update-change`.
- Plugin commands: `propose.md`, `update.md`, `resolve.md`, `setup.md`.
- Tests: `scripts/flow.test.mts`, `scripts/flow-resolve.test.mts`, `scripts/egm-review.test.mts`,
  `scripts/claude-plugin.test.mts`.
- Documentation and release: `README.md`, `examples/commands.yaml`, `manifest.yaml`,
  `claude-plugin/.claude-plugin/plugin.json`.
- Compatibility: exit codes and report fields do not change. A run from the root that used to go on with an outdated
  worktree now stops with code 2 when that worktree has uncommitted files other than those of a review, and says what to
  commit. A revision of a change whose `tasks.md` holds a box in another form now fails the gate `boxes`.
