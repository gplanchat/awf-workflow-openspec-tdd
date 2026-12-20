# Design: an EGM review that converges

- Status: draft, revision 2 (2026-12-21).
- Target: the next minor release of the pack, with plugin flow 0.8.0.
- Review: revision 1 went through an EGM review (4 Blockers, 27 Majors, 8 Nits). Revision 2 drops the ledger and the
  structured decisions, moves the round limit to `init`, and bounds `/flow:brainstorm`. The last section lists what
  each Blocker of revision 1 led to.

## Context

`flow-review` gives a change to seven EGM reviewers. EGM, the Elephant-Goldfish Model, reviews a document with fresh
agents ("goldfish") that see only the files, one per lens: design, zoom-out, comprehension and four others. A Blocker
stops the run in the state `waiting`. The answer `revise` ends the run; `/flow:resolve` then applies the approved fixes
through `flow-resolve` and `flow-update`, and points to a new `flow-review` run. `/flow:brainstorm` works the same way
on an idea, with six reviewers launched from the Claude Code session.

In use, the loop does not end: each round finds a new Blocker, each fix adds a constraint, and the next round has more
text to read. Four causes come from the process itself:

1. Each round starts from fresh reviewers. They do not know what an earlier round found, so they raise it again or
   contradict it.
2. Each round reviews the whole change, including the passages that the previous round accepted.
3. A Blocker needs no evidence. A reviewer can block on a general expectation ("the spec should also handle X")
   without citing a line of the change.
4. Nothing bounds the number of rounds. Only `proceed` ends the loop.

This design adds three guards: a confidence level with checked evidence on every finding (D1, D2), two rounds at most
(D3), and a second round limited to the fixes of the first (D4). D5 applies the first two to `/flow:brainstorm`.

## Glossary

- **Round**: one `flow-review` run that reaches its `report` step with the answers of all seven reviewers. Round 1 is
  the first one on a change, or the first one after a reset (D3).
- **Reviewer brief**: the prompt that `egm-review.sh brief` prints for one reviewer: its persona, the files to read and
  the expected JSON object. The **concepts brief** of `/flow:brainstorm` is a different file, `.awf/briefs/<change>.md`.
- **Evidence**: the part of a finding that a person or a script checks: a file, its lines and an exact quote (D1).
- **Lead**: a finding without evidence. The report lists it apart, and it counts neither as a Blocker nor as a Major.
- **Downgrade**: the change of a Blocker into a Major by `save`, when its evidence does not hold (D2).
- **Susan run**: a run of the pack by the Susan orchestrator, in a fresh clone, recognised by `NEXUS_AGENT_RUN_ID`. A
  **local run** is any other run, in a worktree `.worktrees/propose-<change>`.

## Goals

- A Blocker rests on a quote of the change that a script finds in the file.
- A change reaches `proceed` or `abandon` after two rounds at most, unless a person resets the review.
- Round 2 can block only on a line that the fixes of round 1 added.
- A finding cut by these rules stays visible in the report, as a Major or a lead.

## Non-goals

- Changing the EGM plugin. Its personas and skills come from `google/elephant-goldfish-model`; every rule of this
  design lives in the reviewer brief, the prompt and the scripts of the pack, and in the commands of the plugin.
- Judging whether a finding is right. The checks of D2 test that the quoted passage exists. A quote of the change
  itself shows where the passage is, and proves nothing of the failure that the reviewer derives from it.
- Recording a decision per finding. `/flow:resolve` keeps its current inputs; D4 carries round 1 to round 2 through
  the report and the diff.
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
`confidence` counts as `unsourced`.

The reviewers keep `Read`, `Grep` and `Glob` only, so their evidence is always a file of the repository.

`prompts/egm-review.md` and `skills/egm-reviewer/SKILL.md` describe these fields and the table above.

### D2. Checks of `save` and how a finding is stored

`egm-review.sh save` already checks the shape of the JSON object. It then checks each finding, in this order:

1. `confidence` is `unsourced`, or missing: the finding becomes a lead.
2. A Blocker whose `confidence` is `inferred`, or without `failure`: Major, reason `no verified evidence`.
3. A `verified` finding whose file does not exist, or whose quote is not in the file: Major for a Blocker, `inferred`
   for the others, reason `quote not found`. The lookup collapses each run of white space to one space, in the quote
   and in the file, and searches the whole file; `lines` serves only for display.
4. In round 2: a Blocker whose quote is not in the lines that the diff of the round adds to that file (D4): Major,
   reason `outside the fixes of round 1`.

`save` writes `.awf/status/egm/<reviewer>.json` with the result of the checks in each finding:

- A lead keeps its `severity` and gains `"lead": true`.
- A downgraded finding gets its new `severity` and gains `"downgraded": {"from": "Blocker", "reason": "quote not found"}`.

The functions that read these files change with them. `count` and the per-severity sections of `report` skip the
findings with `lead`. `all_findings` and `op_findings` carry `lead` and `downgraded` through. `report` adds a section
`Leads` after `Nit`, where each lead has the label `note (lead)`, and shows the reason of each downgraded finding.
`flow-review.json` gains `round`, `leads` and `downgraded`; `blockers` counts the Blockers left after the checks, so
the decision to stop in `waiting` reads only those. A Susan run reads `status` only, which keeps its meaning.

The checks run in `save` because the prompt alone does not catch a passage cited from memory: such a quote reads
right, and only a lookup in the file tells it apart.

`save` reads everything else it needs from `.awf/status/egm/` (the round and the diff that `init` writes there, D3 and
D4), so its arguments and the `save` step of `workflows/egm-reviewer.yaml` stay as they are.

### D3. Two rounds at most, counted by `init`

Every round is a new `flow-review` run: `revise` ends the run, and `/flow:resolve` points to a fresh one. `awf resume`
starts from the step `check`, after `init`. So `init` runs once in each round, and the limit lives there.

- `egm-review.json` in the change gains `rounds`: one entry per round, `{round, commit, run, blockers, majors}`, and one
  entry `{reset: true, run, date}` per reset. `report` appends the entry of its round.
- `record` writes `openspec/changes/<change>/egm-review.json` and `egm-review.md` in every mode. A Susan run commits
  them, as today. A local run leaves them in the worktree, and the next commit of the flow takes them along:
  `flow.sh commit` stages with `git add -A` (`scripts/flow.sh:313`), for `update` as for `accept`. `HEAD` does not
  move during the review, so `accept.md` stays as it is.
- `init` counts the entries of `rounds` after the last reset. With two, it exits with status 2 and this message on
  stderr: "The change <change> has had two EGM review rounds. Accept it with /flow:accept if the remaining findings can
  wait for a follow-up change, or split it. To review it from the start, run flow-review again with
  egm_reset=true." The `on_failure` of the `init` step in `flow-review.yaml` gives `{{.states.init.Stderr}}`.
- `init` takes a second argument, `'{{.inputs.egm_reset}}'`, from a new input of `flow-review` (default `false`). With
  `true`, `init` appends the reset entry and starts round 1 on the current commit. Only a person passes it: no command
  of the plugin does.
- In round 2, `ask` offers `proceed` and `abandon`, with `proceed` recommended. A `revise` given anyway on resume leads
  to a third run, which `init` stops.

The count holds whether the next run comes from `revise` and `/flow:resolve`, or from a person who runs `flow-review`
again by hand.

Two rounds: the second one reviews only the fixes, and a third one would review fixes of fixes, where the loop
described in the context starts again.

### D4. Round 2 reviews the fixes

- `init` of round 2 writes `.awf/status/egm/round` (the number) and `.awf/status/egm/diff`:
  `git diff <commit of round 1>..HEAD -- <change files>`, limited to the files that the reviewers read (`change_files`
  with the scope `all`: `proposal.md`, `design.md`, `specs/**/spec.md`, `tasks.md`). `egm-review.md` and
  `egm-review.json` stay out of the diff.
- The reviewer brief of round 2 adds the diff and the findings of round 1 from `egm-review.json`, and says that a
  Blocker of this round quotes a line added by that diff. `save` enforces it (D2, check 4). A Blocker that quotes an
  unchanged line comes out as a Major.
- `report` lists the Majors of round 2 like those of round 1. At `ask`, the person decides whether they wait for a
  follow-up change (`proceed`) or end the change (`abandon`).

### D5. `/flow:brainstorm`

`brainstorm.md` changes its step 4:

- Before the first review, the session writes the idea to `.awf/briefs/<change>.md`, the file of the concepts brief,
  under a heading `Hypothesis`. The reviewers read that file, so a finding on the idea can quote it.
- The prompt of each of the six reviewers asks for the confidence and the evidence of D1.
- Before acting on a finding, the session looks up its quote with `Grep`. A finding whose quote is not found counts as
  `inferred`.
- Only a `verified` finding can change the direction of the concepts brief. The others go to a section `Later` of the
  brief, next to a section `Out of scope` that the brief always has.
- Two rounds at most: after the second, the session writes the brief with the remaining findings under `Later`.

`/flow:propose` reads neither `Later` nor `Out of scope` as a requirement.

## Tests

`scripts/egm-review.test.mts` covers, with recorded reviewer answers:

- `save`: a verified Blocker whose quote is in the file stays a Blocker, even at other lines than `lines`; a missing
  file, a quote absent from the file, an `inferred` Blocker and a Blocker without `failure` become Majors with their
  `downgraded` reason; an `unsourced` finding and a finding without `confidence` get `lead: true`; white space
  differences in a quote do not downgrade it.
- `save` in round 2: a Blocker quoting an added line stays; one quoting an unchanged line becomes a Major.
- `report`: the `Leads` section, the reasons, the new fields of `flow-review.json`, a round entry appended to `rounds`,
  `waiting` only when a Blocker is left, and `count` that skips leads.
- `findings`: leads and downgrades carried through.
- `init`: round 2 writes `round` and a `diff` without `egm-review.*`; a third round exits with status 2 and its
  message; `egm_reset=true` appends the reset entry and starts round 1.
- `record`: a local run writes `egm-review.json` without a commit; a Susan run commits it.
- `ask` in round 2 offers `proceed` and `abandon` only.

`scripts/claude-plugin.test.mts` checks that no command passes `egm_reset`.

## Releases

One pack release carries D1 to D4:

- `prompts/egm-review.md` and `skills/egm-reviewer/SKILL.md` (D1);
- `scripts/egm-review.sh`: `init`, `brief`, `save`, `count`, `all_findings`, `report`, `ask`, `record`, `op_findings`;
- `workflows/flow-review.yaml`: input `egm_reset`, its argument to `init`, and an `on_failure` of `init` that gives
  its stderr;
- `workflows/egm-reviewer.yaml`: its description, which names the checks of `save`; its steps stay.

The plugin flow moves to 0.8.0 with `review.md` (leads, downgrades, the two answers of round 2, the message of a third
round) and `brainstorm.md` (D5). Each release bumps `version` in `manifest.yaml`, `PACK_VERSION` in
`claude-plugin/scripts/setup.sh` and the version of `plugin.json`.

## Risks and open questions

1. A real Blocker that round 1 missed, found in round 2 outside the diff, becomes a Major. It stays in the report; a
   person who judges it blocking answers `abandon`, or resets the review (D3).
2. The 20-character minimum of a quote keeps out quotes such as "the export". The figure comes from no measure; it is
   to revise after use.
3. In a local run, `egm-review.json` stays uncommitted between the review and the next commit of the flow. A person
   who discards the changes of the worktree loses the count of rounds, and the next review is round 1.
4. Changes already under review have no `rounds`: their next review is round 1.

## Changes since revision 1

| Blocker of revision 1 | Revision 2 |
|---|---|
| The round limit sat in `decide`, which a fresh run from `/flow:resolve` never reaches | `init` counts the rounds (D3) |
| Decisions were lost when no fix was approved, and `flow-resolve` applied a contested finding | No structured decisions; `flow-resolve` stays as it is |
| `/flow:brainstorm` had no round limit | Two rounds at most, idea written to a file first (D5) |
| Ids repeated after a reset | No ids: nothing refers to a finding of an earlier round by id |

The Majors also led to the quote searched in the whole file, the diff limited to the files reviewed, the stored shape
of a lead and of a downgrade, `egm-reviewer.yaml` in the releases, `accept.md` left unchanged, and the terms Susan run
and reviewer brief defined.
