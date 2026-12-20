# Design: an EGM review that converges

- Status: draft, revision 1 (2026-12-20).
- Target: the next minor release of the pack, with plugin flow 0.8.0.
- Review: an EGM review of this design before any code.

## Context

`flow-review` gives a change to seven EGM reviewers (fresh agents with read-only tools, one per lens of the
Elephant-Goldfish Model). A Blocker stops the run in the state `waiting`; the answer `revise` leads to `/flow:resolve`,
which applies the approved fixes through `flow-update`, then reviews the change again. `/flow:brainstorm` works the
same way on an idea, with six reviewers launched from the session.

In use, the loop does not end: each round finds a new Blocker, each fix adds a constraint, and the next round has more
text to read. Four causes come from the process itself:

1. Each round starts from fresh reviewers. They do not know what an earlier round settled, so they raise it again or
   contradict it.
2. Each round reviews the whole change, not the fixes of the previous round.
3. A Blocker needs no evidence. A reviewer can block on a general expectation ("the spec should also handle X")
   without citing a line of the change.
4. Nothing bounds the number of rounds. Only `proceed` ends the loop.

This design adds three guards: a confidence level with checked evidence on every finding (D1, D2), a ledger of the
decisions given to every later round (D3), and two rounds at most, the second one limited to the fixes (D4).

## Glossary

- **Round**: one run of the seven reviewers on a change. Round 1 is the first review of the change, or the first one
  after a reset (D4).
- **Ledger**: `openspec/changes/<change>/review-ledger.json`, the rounds of a change and the decision taken on each of
  their findings (D3).
- **Evidence**: the part of a finding that a person or a script checks: a file, its lines and an exact quote (D1).
- **Lead**: a finding without evidence. The report lists it apart, and it counts neither as a Blocker nor as a Major.
- **Downgrade**: a Blocker that `save` turns into a Major because its evidence does not hold (D2).

## Goals

- A Blocker rests on a quote of the change that a script finds in the file, at the lines cited.
- A finding settled in one round does not come back in the next one, unless the fixes changed it.
- A change reaches `proceed` or `abandon` after two rounds at most, unless a person resets the review.
- A finding cut by these rules stays visible in the report, as a Major or a lead.

## Non-goals

- Changing the EGM plugin. Its personas and skills come from `google/elephant-goldfish-model`; every rule of this
  design lives in the brief, the prompt and the scripts of the pack, and in the commands of the plugin.
- Judging whether a finding is right. The checks of D2 test that the evidence exists, not that the reasoning holds.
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

The reviewers keep `Read`, `Grep` and `Glob` only, so their evidence is always a file of the repository, never the
output of a command.

### D2. Checks of `save` and downgrades

`egm-review.sh save` already checks the shape of the JSON object. It also checks each finding, in this order, and
writes the result into the finding (`checked: true`, or `downgraded` with its reason):

1. `confidence` is `unsourced`, or missing: the finding becomes a lead.
2. A Blocker whose `confidence` is `inferred`, or without `failure`: Major, reason `no verified evidence`.
3. A `verified` finding whose file does not exist, or whose quote, with runs of white space collapsed to one, is not
   found within `lines` (two lines of margin on each side): Major for a Blocker, `inferred` for the others, reason
   `quote not found`.
4. From round 2: a Blocker whose quote is not in a line added by the diff of the round (D4): Major, reason `outside
   the fixes of round <n-1>`.

The report keeps every finding. `review.md` gains a section `Leads` after `Nit`, and each downgraded finding shows its
reason. `flow-review.json` gains `round`, `leads` and `downgraded`; `blockers` counts the Blockers left after the
checks, so the decision to stop in `waiting` reads only those. The fields are additive: Susan reads `status` and
needs no change.

I put the checks in `save`, not in the prompt: the prompt asks for the evidence, but a reviewer that cites a passage
from memory writes a plausible quote, and only a lookup in the file tells it apart.

### D3. The ledger of decisions

`openspec/changes/<change>/review-ledger.json` holds the rounds of the change:

```json
{"rounds": [{
  "round": 1, "commit": "4f2c9a1", "run": "b12034b4-...",
  "findings": [{"id": "R1-design-2", "reviewer": "design", "severity": "Blocker", "finding": "...",
                "decision": "fixed", "note": "The export reads the state at the end of the period."}]
}]}
```

- `egm-review.sh report` gives each finding an id `R<round>-<reviewer>-<n>`, shown in `review.md`, and appends the round
  to the ledger with `decision: "open"` on each Blocker and Major.
- `/flow:resolve` records the decision on each finding it goes through with the user: `fixed`, `contested` (the user
  rejects it, with the reason), or `later` (left to a follow-up change). It passes them to `flow-resolve` through a new
  input `decisions`, one line `<id> <decision> <note>` each; `egm-review.sh decisions` writes them.
- `proceed` records the open Blockers as `accepted`.
- From round 2, the brief gives the ledger to the reviewers inside `<settled_decisions>`, with this rule: a finding
  that the ledger settles is not reported again, unless the diff of the round changes the passage it cites.

The ledger lives in the change, next to the `egm-review.json` that a Susan run already records there, so it survives
a fresh clone and leaves with the change when it is archived. `flow-review` commits it alone on the proposal branch,
in every mode. The reviewers do not review it: `change_files` does not list it.

`/flow:accept` compares the `commit` of `flow-review.json` with `HEAD` of the worktree to tell whether the change moved
since its review. A ledger commit moves `HEAD` without changing the change, so `accept.md` compares the trees instead:
`git diff --quiet <commit> HEAD -- . ':!openspec/changes/<change>/review-ledger.json'`.

### D4. Two rounds at most

- Round 1 reviews the whole change, as today.
- Round 2 reviews the fixes. The brief adds the diff `git diff <commit of round 1>..HEAD -- openspec/changes/<change>`
  (the ledger excluded), and says that a Blocker of this round cites a line added by that diff. `save` enforces it (D2,
  check 4). Findings outside the diff are reported at Major or below, and `/flow:resolve` offers to record them as
  `later`.
- After round 2, `ask` offers `proceed` and `abandon` only. `egm-review.sh decide` rejects `revise` with a message
  that names the two ways out: record the remaining findings as `later` and accept, or split the change.
- `flow-review --input egm_reset=true` starts round 1 again on the current commit. The reset is recorded in the
  ledger, with the run and the date, and only a person starts it: no command of the plugin passes that input.

Two rounds, not three: the second already reviews only fixes, and a third would review fixes of fixes, where the
loop of this design starts again.

### D5. `/flow:brainstorm`

`brainstorm.md` adds three rules to its step 4:

- The prompt of each of the six reviewers asks for the confidence and the evidence of D1.
- Before treating a finding as one that changes the direction of the brief, the session looks up its quote with
  `Grep`. A finding whose quote is not found is treated as `inferred`.
- Only a `verified` finding can change the direction of the brief. The others go to a section `Later` of the brief,
  next to a section `Out of scope` that the brief always has.

`/flow:propose` reads neither section as a requirement.

## Tests

`scripts/egm-review.test.mts` covers, with recorded reviewer answers:

- `save`: a verified Blocker whose quote is in the file stays a Blocker; a quote outside `lines`, a missing file, an
  `inferred` Blocker and a Blocker without `failure` become Majors with their reason; an `unsourced` finding and a
  finding without `confidence` become leads; white space differences in a quote do not downgrade it.
- `save` in round 2: a Blocker quoting an added line stays; one quoting an unchanged line becomes a Major.
- `report`: ids, the `Leads` section, the reasons, the new fields of `flow-review.json`, and `waiting` only when a
  Blocker is left.
- The ledger: round 1 appended, `decisions` written, `proceed` marks open Blockers `accepted`, the brief of round 2
  holds `<settled_decisions>` and the diff.
- `decide` rejects `revise` after round 2; `egm_reset=true` starts round 1 and records the reset.

`scripts/claude-plugin.test.mts` checks that `resolve.md` passes `decisions` and that no command passes `egm_reset`.

## Releases

One pack release carries D1 to D4: `prompts/egm-review.md`, `skills/egm-reviewer/SKILL.md`, `scripts/egm-review.sh`,
`workflows/flow-review.yaml` (input `egm_reset`, ledger commit), `workflows/flow-resolve.yaml` (input `decisions`). The
plugin flow moves to 0.8.0 with `accept.md` (D3), `resolve.md`, `review.md` (ids, leads, the two answers after round 2) and
`brainstorm.md` (D5). Each release bumps `version` in `manifest.yaml`, `PACK_VERSION` in
`claude-plugin/scripts/setup.sh` and the version of `plugin.json`.

## Risks and open questions

1. A reviewer that quotes the right words at other lines gets downgraded. The margin of two lines in D2 absorbs small
   shifts; if downgrades of real Blockers show up in use, the check can search the whole file instead.
2. A real Blocker that round 1 missed, found in round 2 outside the diff, becomes a Major. It stays in the report and
   `/flow:resolve` offers to record it as `later`; a person who judges it blocking resets the review (D4).
3. The 20-character minimum of a quote is a guess that keeps out quotes such as "the export". To revise after use.
4. Committing the ledger in a local run adds a commit on the proposal branch at each round. `flow-accept` merges that
   branch as it is today; whether to squash these commits is left open.
5. Changes already under review have no ledger: their next review is round 1.
