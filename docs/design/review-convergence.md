# Design: an EGM review that converges

- Status: draft, revision 3 (2026-12-21).
- Target: the next minor release of the pack, with plugin flow 0.8.0.
- Review: revision 1 went through a first EGM review round (4 Blockers), revision 2 through a second one (4 Blockers,
  all on the round limit and the storage of a lead). By the rule of this design, the second round is the last one:
  revision 3 fixes its findings without a third round, and the OpenSpec change drawn from this note gets its own
  review. The last section lists what each Blocker led to.

## Context

`flow-review` gives a change to seven EGM reviewers. EGM, the Elephant-Goldfish Model, reviews a document with fresh
agents ("goldfish") that see only the files, one per lens: design, zoom-out, comprehension and four others. A Blocker
stops the run in the state `waiting`, and a person answers `proceed`, `revise` or `abandon` with `awf resume`. The
answer `revise` ends the run; `/flow:resolve` then applies the approved fixes through `flow-resolve` and `flow-update`,
and runs `flow-review` again. `/flow:brainstorm` works the same way on an idea, with six reviewers launched from the
Claude Code session.

In use, the loop does not end: each round finds a new Blocker, each fix adds a constraint, and the next round has more
text to read. Four causes come from the process itself:

1. Each round starts from fresh reviewers. Their reviewer brief holds none of the findings of an earlier round, so
   they raise them again or contradict them.
2. Each round reviews the whole change, including the passages that the previous round accepted.
3. A Blocker needs no evidence. A reviewer can block on a general expectation ("the spec should also handle X")
   without citing a line of the change.
4. Nothing bounds the number of rounds. Only `proceed` ends the loop.

This design adds two guards: a confidence level with checked evidence on every finding (D1, D2), and two rounds at
most after a `revise` (D3), the second one given the findings and the diff of the first (D4). D5 applies both to
`/flow:brainstorm`.

## Glossary

- **awf**: the CLI that runs the workflows of the pack. `flow-review` has the steps `init`, `check`, `reviewers`,
  `report`, `ask` and `decided`; `awf resume <run> --from check` restarts a stopped run at `check`, after `init`.
- **Round**: one `flow-review` run that reaches its `report` step with the answers of all seven reviewers. A change is
  in round 2 when the round before ended with `revise`, and in round 1 otherwise (D3).
- **Reviewer brief**: the prompt that `egm-review.sh brief` prints for one reviewer: its persona, the files to read and
  the expected JSON object. The **concepts brief** of `/flow:brainstorm` is a different file, `.awf/briefs/<change>.md`.
- **Evidence**: the part of a finding that a person or a script checks: a file, its lines and an exact quote (D1).
- **Lead**: a finding without evidence. The report lists it apart, and it counts neither as a Blocker nor as a Major.
- **Downgrade**: the change of a Blocker into a Major by `save`, when its evidence does not hold (D2).
- **Label**: the Conventional Comments label that the report gives a finding: `issue (blocking)` for a Blocker,
  `issue (non-blocking)` for a Major, `nitpick (non-blocking)` for a Nit, and `note (lead)` for a lead.
- **Susan run**: a run of the pack by the Susan orchestrator, in a fresh clone, recognised by `NEXUS_AGENT_RUN_ID`. A
  **local run** is any other run.

## Goals

- A Blocker rests on a quote that a script finds in a file of the repository.
- After a `revise`, a change reaches `clean`, `proceed` or `abandon` in one more round at most, unless a person resets
  the review.
- A finding cut by these rules stays visible in the report, as a Major or a lead.

## Non-goals

- Changing the EGM plugin. Its personas and skills come from `google/elephant-goldfish-model`; every rule of this
  design lives in the reviewer brief, the prompt and the scripts of the pack, and in the commands of the plugin.
- Judging whether a finding is right. The checks of D2 test that the quoted passage exists. A quote of the change
  itself shows where the passage is, and does not prove the failure that the reviewer derives from it.
- Recording a decision per finding. `flow-resolve` keeps its inputs; D4 carries round 1 to round 2 through the reviewer
  brief.
- Blocking round 2 on the lines that the fixes added. Revision 2 had that check; it gave nothing that the round limit
  does not give, and it turned undecided Blockers into Majors when the diff was empty.
- Checking the evidence of `/flow:brainstorm` by script. Its reviewers answer in the session, outside any workflow (D5).

## Decisions

### D1. Confidence and evidence of a finding

The JSON object that each reviewer returns gains three fields per finding:

```json
{"findings": [{
  "severity": "Blocker",
  "confidence": "verified",
  "evidence": {"path": "openspec/changes/add-export/specs/export/spec.md", "lines": "41-44",
               "quote": "The export SHALL include every order of the period."},
  "failure": "An order cancelled after the end of the period is exported, then counted twice by the next export.",
  "scope": "specs/export/spec.md:41-44",
  "finding": "The requirement does not say which state of an order the export reads.",
  "recommendation": "State that the export reads the state at the end of the period, and add the scenario."
}]}
```

| Level | `confidence` | Evidence required | Effect |
|---|---|---|---|
| 1 | `verified` | `evidence` with `path`, `lines` and an exact `quote` of at least 20 characters | May block |
| 2 | `inferred` | `evidence.path` of the files read; the reasoning goes in `finding` | A Blocker becomes a Major |
| 3 | `unsourced` | `evidence` is `"No direct evidence found"` | A lead, whatever its severity |

A Blocker also needs `failure`: the case that goes wrong, as an input and what follows. A gap ("the spec does not
handle X") is quoted through the passage where it belongs, the requirement that lacks the scenario. A finding without
`confidence` counts as `unsourced`. `evidence.path` is relative to the root of the repository.

The reviewers keep `Read`, `Grep` and `Glob` only, so their evidence is always a file of the repository.

`prompts/egm-review.md` and `skills/egm-reviewer/SKILL.md` describe these fields and the table above.

### D2. Checks of `save` and how a finding is stored

`egm-review.sh save` already checks the shape of the JSON object. It then checks each finding, in this order:

1. `confidence` is `unsourced`, or missing: the finding becomes a lead.
2. A Blocker whose `confidence` is `inferred`, or without `failure`: Major, reason `no verified evidence`.
3. A `verified` finding whose quote is shorter than 20 characters, whose file does not exist, or whose quote is not in
   the file: Major for a Blocker, `inferred` for the others, reason `quote too short` or `quote not found`. The lookup
   collapses each run of white space to one space, in the quote and in the file, and searches the whole file; `lines`
   serves only for display.

`save` writes `.awf/status/egm/<reviewer>.json` with the result of the checks in each finding:

- A lead gets the severity `Lead`, and keeps the one the reviewer gave in `"lead": {"from": "Blocker"}`.
- A downgraded finding gets its new severity and gains `"downgraded": {"from": "Blocker", "reason": "quote not found"}`.

With its own severity, a lead stays out of every filter on `Blocker`, `Major` or `Nit` that exists today: `count`,
the per-severity sections of `report`, and `findings blocking`, the list that `flow-resolve` sends to `flow-update`.
The map of labels gains `Lead: "note (lead)"`. `report` adds a section `Leads` after `Nit`, and shows the reason of
each downgraded finding. `all_findings` carries `lead` and `downgraded` into `egm-review.json`.

`flow-review.json` gains `round`, `leads` and `downgraded`; `blockers` counts the Blockers left after the checks, and
`report` stops the run in `waiting` only on those. Susan reads only `status`, whose values do not change.

The checks run in `save` because the prompt alone does not catch a passage cited from memory: such a quote reads
right, and only a lookup in the file tells it apart. The arguments of `save` and the `save` step of
`workflows/egm-reviewer.yaml` stay as they are.

### D3. Two rounds at most after a `revise`

Every round is a new `flow-review` run: `revise` ends the run, and `/flow:resolve` starts a fresh one. `awf resume`
starts from `check`, after `init`, so `init` runs once in each round and holds the limit.

**The history.** `egm-review.json` in the change gains `rounds`, one entry per round:
`{"round": 1, "commit": "4f2c9a1", "run": "b12034b4-...", "outcome": "waiting"}`, and one entry
`{"reset": true, "run": "...", "date": "..."}` per reset.

- `report` appends the entry of its round, with the outcome `clean` or `waiting`.
- `decided` sets the outcome of the last entry to the answer: `accepted`, `revise` or `abandoned`.
- `record` writes `egm-review.json` from `flow-review.json` as today, and copies `rounds` from the existing file before
  it writes. Only `report`, `decided` and `init` change `rounds`.

**Where the history lives.** `record` writes `openspec/changes/<change>/egm-review.json` and `egm-review.md` on any
branch other than the base branch (`main`), in every mode. A Susan run commits them, as today. A local run leaves them
in the worktree `.worktrees/propose-<change>`, and the next commit of the flow takes them along: `flow.sh commit`
stages with `git add -A` (`scripts/flow.sh:313`), for `update` as for `accept`. `HEAD` does not move during the
review, so `accept.md` stays as it is. On the base branch `record` writes nothing, as today, so a review run there has
no history and no limit (Risk 3).

**What `init` does**, before it clears `.awf/status/egm/`, so a stop keeps the report of the round before:

1. With `egm_reset=true`, it appends a reset entry and starts round 1.
2. When the last entry after the last reset has the outcome `waiting`, it stops: that round has a question without an
   answer. The message gives the resume line of that run:
   `awf resume <run> --from check --input egm_decision=<answer>`.
3. Otherwise the round is 2 when the last entry has the outcome `revise`, and 1 in every other case: no entry,
   `clean`, `accepted`, `abandoned`, or a reset. A clean review or a `proceed` thus starts the count again, and a
   change updated weeks later gets a full review.

A stop of `init` exits with a new status, 4, documented in the description of `flow-review.yaml`, with the message as
`on_failure` message (`{{.states.init.Stderr}}`). `review.md` step 5 recognises it and shows the message.

**What round 2 changes in the answers.** `ask` offers `proceed` and `abandon`, with no recommendation. `decided`, which
runs after the clone is on the proposal branch and reads the round from `egm-review.json`, exits with status 2 on
`revise` in round 2, with the message: "The change <change> is in its second review round after a revise. Answer
proceed to accept it with the remaining findings for a follow-up change, or abandon to drop or split it." So the outcome
`revise` never ends a round 2, and no third round starts.

**The reset.** `egm_reset` is a new input of `flow-review` (default `false`), passed to `init` as a second argument.
No command of the plugin passes it, and `review.md` says so in its guardrails. A person types it to review a change
from the start, for example after a change of scope.

I chose two rounds because the second one reviews the fixes with the findings of the first in hand, and a third one
would review fixes of fixes, where the loop described in the context starts again.

### D4. The reviewer brief of round 2

`brief` reads the round from `.awf/status/egm/round`, which `init` writes. In round 2 it adds:

- the findings of round 1, from `egm-review.json`, with the rule: a finding that round 1 raised and the fixes
  addressed is not raised again, unless the fix itself is wrong;
- the diff `git diff <commit of round 1> -- <change files>`, against the working tree, limited to the files that the
  reviewers read (`change_files` with the scope `all`). `egm-review.md` and `egm-review.json` stay out of it. The diff
  focuses the reviewers on the fixes; no check of `save` depends on it.

### D5. `/flow:brainstorm`

`brainstorm.md` step 4 follows the skill `egm-brainstorm` of the EGM plugin with more differences:

- A round is one launch of the six reviewers, in Step 2 of the skill.
- Before the first round, the session writes the idea to `.awf/briefs/<change>.md` under a heading `Hypothesis`,
  followed by a line `Review rounds: 0`. When the file already exists, the session reads the count from it and keeps
  the file. The reviewers read that file, so a finding on the idea can quote it.
- The prompt of each reviewer asks for the confidence and the evidence of D1.
- Before acting on a finding, the session looks up its quote with `Grep`. A finding whose quote is not found counts as
  `inferred`. Only a `verified` finding can change the direction of the concepts brief; the others go to a section
  `Later`.
- When the session writes the brief in Step 2.4, it uses the template of the skill and keeps `Hypothesis`, the line of
  rounds, now increased by one, and `Later` above the `Overview`. Out of scope goes to the section `Out-of-Scope
  Non-Goals` of the template.
- After the second round, the session skips the loop of Step 3 and leaves out the option `Continue refining` of
  Step 4.

`/flow:propose` reads neither `Later` nor `Out-of-Scope Non-Goals` as a requirement.

## Tests

`scripts/egm-review.test.mts` covers, with recorded reviewer answers:

- `save`: a verified Blocker whose quote is in the file stays a Blocker, even at other lines than `lines`; a missing
  file, a quote absent from the file, a quote under 20 characters, an `inferred` Blocker and a Blocker without
  `failure` become Majors with their reason; an `unsourced` finding and a finding without `confidence` get the
  severity `Lead`; white space differences in a quote do not downgrade it.
- `report`: the `Leads` section, the reasons, the new fields of `flow-review.json`, the round entry appended,
  `waiting` only when a Blocker is left, and `count` without the leads.
- `findings blocking` leaves out a lead that a reviewer had marked Blocker; `findings all` labels it `note (lead)`.
- `record`: report, then `decided revise`, leaves one entry with the outcome `revise`; a local run writes
  `egm-review.json` without a commit; a Susan run commits it; on the base branch nothing is written.
- `init`: after `revise` it starts round 2 and writes `round`; after `clean` or `accepted` it starts round 1; with a
  last outcome `waiting` it exits with status 4 and the resume line, and `.awf/status/egm/` keeps its files;
  `egm_reset=true` appends the reset entry and starts round 1.
- `brief` in round 2: the findings of round 1 and a diff without `egm-review.*`, uncommitted edits included.
- `ask` in round 2 offers `proceed` and `abandon`; `decided revise` in round 2 exits with status 2 and its message.

`scripts/claude-plugin.test.mts` checks that no command passes `egm_reset`, that `review.md` names status 4, and that
`brainstorm.md` holds the rules of D5: `Hypothesis`, `Review rounds`, the confidence of D1, `Later`, and the stop after
the second round.

## Releases

One pack release carries D1 to D4:

- `prompts/egm-review.md` and `skills/egm-reviewer/SKILL.md` (D1);
- `scripts/egm-review.sh`: `init`, `brief`, `save`, `count`, `LABELS`, `all_findings`, `report`, `ask`, `decided`,
  `record`, and its header comment, which describes the recording in every mode;
- `workflows/flow-review.yaml`: its version, its description (status 4, `rounds`, recording in every mode), the input
  `egm_reset`, and the `on_failure` of `init`;
- `workflows/egm-reviewer.yaml`: its description, which names the checks of `save`; its steps stay.

The plugin flow moves to 0.8.0 with `review.md` (leads, downgrades, the two answers of round 2, status 4, and the
guardrail on `egm_reset`) and `brainstorm.md` (D5). Each release bumps `version` in `manifest.yaml`, `PACK_VERSION` in
`claude-plugin/scripts/setup.sh` and the version of `plugin.json`.

## Risks and open questions

1. In round 2, a valid Blocker on a fix leaves `proceed` or `abandon`. A person who wants to fix it once more resets
   the review, which starts a full round 1.
2. No measurement supports the 20-character minimum of a quote; revise it after use.
3. A review run on the base branch has no history, so no limit. `review.md` runs `flow-review` there only when no
   worktree `.worktrees/propose-<change>` exists.
4. In a local run, `egm-review.json` stays uncommitted between the review and the next commit of the flow. A person
   who discards the changes of the worktree loses the history, and the next review is round 1.
5. The guardrail on `egm_reset` is a rule of `review.md`: the allowed tools of the command cover `awf run
   openspec-tdd/flow-review` with any input.
6. When `/flow:resolve` approves no fix, its step 6 still runs round 2 on an unchanged change. The round then offers
   `proceed` and `abandon` on the same findings.
7. Changes already under review have no `rounds`: their next review is round 1.

## Changes since revision 2

| Blocker of round 2 | Revision 3 |
|---|---|
| After a `revise` in round 2, the third run sent the person to `/flow:accept`, which refuses that status | `decided` refuses `revise` in round 2, and `init` names the resume line of an unanswered round (D3) |
| `record` rewrote `egm-review.json` and lost `rounds` | `record` copies `rounds` from the existing file (D3) |
| A lead kept the severity `Blocker`, and `findings blocking` sent it to `flow-update` | A lead gets the severity `Lead` (D2) |
| Round 2 on an empty diff downgraded every Blocker | The check on added lines is gone (Non-goals) |

The Majors of round 2 also led to: clean and accepted rounds that start the count again, status 4 for a stop of
`init`, `init` that stops before it clears the report, the diff against the working tree, the 20-character minimum
checked by `save`, the rounds of `/flow:brainstorm` stored in the concepts brief and the steps of the skill that D5
replaces, the base branch named as a risk, `decided` and the header comments in the releases, and the glossary entries
for awf and labels.

## Changes since revision 1

| Blocker of round 1 | Revision 2 |
|---|---|
| The round limit sat in `decide`, which a fresh run from `/flow:resolve` never reaches | `init` counts the rounds (D3) |
| Decisions were lost when no fix was approved, and `flow-resolve` applied a contested finding | No structured decisions; `flow-resolve` stays as it is |
| `/flow:brainstorm` had no round limit | Two rounds at most, idea written to a file first (D5) |
| Ids repeated after a reset | No ids: nothing refers to a finding of an earlier round by id |
