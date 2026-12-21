# Proposal

## Why

The EGM review of a change does not converge. `flow-review` gives a change to seven EGM reviewers (the Elephant-Goldfish
Model: fresh agents, one per lens, that see only the files), and a Blocker stops the run until a person answers
`proceed`, `revise` or `abandon`. After `revise`, `/flow:resolve` applies the approved fixes and runs `flow-review`
again. In use, each round finds a new Blocker, each fix adds a constraint, and the next round has more text to read.
Four causes come from the process:

1. Each round starts from fresh reviewers whose brief holds none of the findings of the earlier round, so they raise
   them again or contradict them.
2. Each round reviews the whole change, including the passages the previous round accepted.
3. A Blocker needs no evidence: a reviewer can block on a general expectation without citing a line of the change.
4. Nothing bounds the number of rounds: only `proceed` ends the loop.

`/flow:brainstorm` has the same loop on an idea, with six reviewers launched from the Claude Code session.

## Goals

- A Blocker of `flow-review` rests on a quote that a script finds in a file of the repository.
- After a `revise`, a change reaches `clean`, `proceed` or `abandon` in one more round at most, unless a person resets
  the review.
- A finding cut by these rules stays visible in the report, as a Major or a lead (a finding without evidence, listed
  apart).
- `/flow:brainstorm` runs two review rounds at most, and only a finding whose quote it finds changes the direction of
  the concepts brief.

## Non-goals

- Changing the EGM plugin. Its personas and skills come from `google/elephant-goldfish-model`; every rule of this change
  lives in the reviewer brief, the prompt and the scripts of the pack, and in the commands of the plugin.
- Judging whether a finding is right. The checks test that the quoted passage exists; a quote shows where the passage
  is and does not prove the failure the reviewer derives from it.
- Recording a decision per finding. `flow-resolve` keeps its inputs; round 1 reaches round 2 through the reviewer brief.
- Blocking round 2 on the lines that the fixes added: the round limit already ends the loop.
- Checking the evidence of `/flow:brainstorm` by script: its reviewers answer in the session, outside any workflow.

## What Changes

- Each finding of a reviewer carries a confidence (`verified`, `inferred` or `unsourced`), its evidence (a file, its
  lines and an exact quote) and, for a Blocker, the case that fails.
- `egm-review.sh save` checks each finding: an unsourced finding becomes a lead with the severity `Lead`; a Blocker
  without verified evidence, without a failure case, or whose quote is absent from the file becomes a Major with its
  reason. The report lists the leads in a section `Leads` and shows the reason of each downgrade.
- `flow-review.json` gains `round`, `leads` and `downgraded`; `blockers` counts only the Blockers left after the checks.
- `egm-review.json` in the change gains `rounds`, the history of the review rounds. The review is recorded in the change
  on any branch other than the base branch, in a local run as in a Susan run (until now, only a Susan run recorded it).
- `init` of `flow-review` counts the rounds: after a `revise`, the next run is round 2. A round left without an answer
  stops `init` with status 4 and the line that answers it. A new input `egm_reset` starts again from round 1.
- In round 2, the reviewer brief holds the findings of round 1 and the diff of the change since round 1; the question
  offers `proceed` and `abandon` only, and `decided` exits with status 2 on `revise`.
- `/flow:brainstorm` stores its round count in the concepts brief, asks its reviewers for the same evidence, checks each
  quote with `Grep`, and stops after the second round.
- Release: pack 0.14.0, plugin flow 0.8.0.

## Capabilities

### New Capabilities

- `egm-review`: the EGM review of a drafted change by `flow-review`: the evidence of a finding and its checks, the
  report, the recorded history of the rounds and the limit of two rounds after a `revise`.
- `egm-brainstorm`: the EGM review of an idea by `/flow:brainstorm`: its rounds, the evidence it asks its reviewers for,
  and what a finding can change in the concepts brief.

### Modified Capabilities

None: `openspec/specs/` holds no capability yet.

## Impact

- Pack: `scripts/egm-review.sh` (header comment, `init`, `brief`, `save`, `count`, the labels, the findings of the
  recorded review, `report`, `ask`, `decided`, `record`), `workflows/flow-review.yaml` (version 1.4.0, description,
  input `egm_reset`, routes of `init` and `decided`), `workflows/egm-reviewer.yaml` (version 1.0.1, description),
  `prompts/egm-review.md`, `skills/egm-reviewer/SKILL.md`, `manifest.yaml`, `README.md`, and the tests
  `scripts/egm-review.test.mts` and `scripts/claude-plugin.test.mts`.
- Plugin flow: `claude-plugin/commands/review.md`, `claude-plugin/commands/brainstorm.md`,
  `claude-plugin/scripts/setup.sh` (`PACK_VERSION`), `claude-plugin/.claude-plugin/plugin.json`.
- Compatibility: Susan reads only `status` of `flow-review.json`, whose values do not change. A change already under
  review has no `rounds`, so its next review is round 1. A local run now leaves `egm-review.json` and `egm-review.md`
  uncommitted in the change until the next commit of the flow.
