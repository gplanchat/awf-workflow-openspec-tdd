# Design

## Context

See `proposal.md`, Why, for the loop this change ends. The current state that shapes the approach:

- `flow-review` (`workflows/flow-review.yaml`, version 1.3.0) runs the steps `init`, `check`, `reviewers`, `report`,
  `ask` and `decided`. `awf resume <run> --from check` restarts a stopped run at `check`, so `init` runs once per run.
  `revise` ends the run in `declined`; `/flow:resolve` applies the fixes through `flow-resolve` and `flow-update`, then
  starts a fresh `flow-review` run.
- `scripts/egm-review.sh` holds every step. `save` checks only the shape of a reviewer's answer
  (`{"findings":[{severity, scope, finding, recommendation}]}`); `report` writes `.awf/status/egm/review.md` and
  `.awf/status/flow-review.json`; `record` writes `egm-review.json` and `egm-review.md` in the change only in a Susan
  run (`NEXUS_AGENT_RUN_ID` set), and commits them.
- The `decided` step of `flow-review.yaml` ends with an unconditional `goto: declined`, and `init` has one
  `on_failure` with status 2. `review.md` step 5 notes that awf exits with code 3 for every failure, so the plugin
  tells failures apart by their message.
- `flow.sh commit` stages with `git add -A` (`scripts/flow.sh:313`), and the `scope` gate of `update` and `accept`
  allows any file under `openspec/changes/<change>/`, so a file left there by a review joins the next commit of the
  flow.
- `/flow:brainstorm` follows the skill `egm-brainstorm` of the EGM plugin and launches six reviewers with `Agent`,
  outside any workflow.

Terms used below: a **round** is one `flow-review` run that reaches `report` with the answers of all seven reviewers; a
**lead** is a finding without evidence, listed apart and counted neither as a Blocker nor as a Major; a **downgrade** is
the change of a Blocker into a Major by `save`; a **local run** is a run without `NEXUS_AGENT_RUN_ID`.

## Goals / Non-Goals

**Goals:**

- The checks of a finding run in `save`, a script step, so they hold whatever the reviewer agent answers.
- The round count lives in a file of the change, so a fresh run, a fresh clone and `/flow:resolve` all read it.
- No new workflow step reads the round count except `init`, `brief`, `ask` and `decided`.

**Non-Goals:**

- No change to the steps of `workflows/egm-reviewer.yaml`, nor to the arguments of `save`.
- No change to `flow-resolve`, `flow-update`, `flow-accept` or `/flow:resolve`.
- No new value of `status` in `flow-review.json`: Susan reads only that field.

## Decisions

### D1. Confidence and evidence of a finding

Each finding of a reviewer's JSON object gains three fields:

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
handle X") is quoted through the passage where it belongs, for example the requirement that lacks the scenario.
`evidence.path` is relative to the root of the repository. The reviewers keep `Read`, `Grep` and `Glob` only, so their
evidence is always a file of the repository.

`prompts/egm-review.md` replaces its JSON example with the one above and adds the table and the two rules.
`skills/egm-reviewer/SKILL.md` adds to its Job: "Give each finding its confidence and evidence, as the prompt
describes; a Blocker without a verified quote and a failure case is reported as a Major."
`egm-review.sh brief` changes its line on the Output Format to name the fields `confidence`, `evidence` and `failure`
next to `severity`, `scope`, `finding` and `recommendation`.

### D2. Checks of `save` and how a finding is stored

`save` keeps its shape check, then checks each finding, in this order, and stops at the first rule that applies:

1. `confidence` is `unsourced`, or missing: severity `Lead`, plus `"lead": {"from": <severity>}`.
2. A Blocker whose `confidence` is `inferred`, or without a non-empty `failure`: severity `Major`, plus
   `"downgraded": {"from": "Blocker", "reason": "no verified evidence"}`.
3. A `verified` finding: the quote, trimmed, shorter than 20 characters gives the reason `quote too short`; an
   `evidence.path` that is absolute, holds a `..` segment, or names no regular file gives `quote not found`; a quote
   absent from the file gives `quote not found`. A Blocker then becomes a Major with `downgraded` and that reason; a
   Major or a Nit gets `confidence` `inferred` and keeps its severity.

The lookup collapses each run of white space to one space, in the quote and in the file (`tr -s '[:space:]' ' '`),
and searches the whole file with `grep -F`; `lines` serves only for display. A path outside the repository counts as
not found, so a reviewer answer never makes `save` read a file outside the repository.

The shape check accepts the severities `Blocker`, `Major` and `Nit` from the reviewer; `Lead` exists only after `save`.

With its own severity, a lead stays out of every filter on `Blocker`, `Major` or `Nit`: `count`, the per-severity
sections of `report`, and `findings blocking`. The map of labels gains `Lead: "note (lead)"`. `report` adds a section
`Leads` after `Nit`, and appends ` Downgraded from Blocker: <reason>.` to the scope line of each downgraded finding.
The findings written to `egm-review.json` carry `lead` and `downgraded` when the stored finding has them.

`write_status` adds to `flow-review.json`: `round` (from `.awf/status/egm/round`, else the `round` of the last entry of
`rounds` in `egm-review.json`, else 1), `leads` (`count Lead`) and `downgraded` (the number of stored findings with
`downgraded`). `blockers` is `count Blocker` after the checks, and `report` exits with 10, the route to `ask`, only when
it is above zero.

### D3. Two rounds at most after a `revise`

**The history.** `openspec/changes/<change>/egm-review.json` gains `rounds`, one entry per round,
`{"round": 1, "commit": "4f2c9a1", "run": "b12034b4-...", "outcome": "waiting"}`, and one entry
`{"reset": true, "run": "...", "date": "2026-12-21T10:00:00Z"}` per reset (`date -u +%FT%TZ`).

`record` takes a second argument, a jq filter applied to the existing `rounds` (`[]` when the file or the field is
missing), and writes the result in the new `egm-review.json`, in both of its branches (fresh findings, or a resumed run
in a fresh clone):

- `report` passes `. + [{round: $round, commit: $commit, run: $run, outcome: "clean" | "waiting"}]`;
- `decided` passes `.[-1].outcome = "accepted" | "revise" | "abandoned"`.

Only `report`, `decided` and `init` change `rounds`.

**Where the history lives.** `record` writes `egm-review.json` and `egm-review.md` when `git branch --show-current`
prints a branch other than `${BASE_BRANCH:-main}`, in every mode; outside a git work tree or on a detached `HEAD` it
writes nothing, like on the base branch. A Susan run commits them alone, as today. A local run stops after the write: the
files stay uncommitted in `.worktrees/propose-<change>`, and the next `flow.sh commit` of the flow takes them along.
`HEAD` does not move during the review, so the `commit` that `flow-accept` compares stays valid. On the base branch
`record` writes nothing and prints why, as today, so a review there has no history and no limit (Risks).

**What `init` does**, in this order, after `on_proposal_branch` and the checks it already makes, and before it clears
`.awf/status/egm/`:

1. With `egm_reset=true`, on a branch where `record` writes, it appends `{reset: true, run, date}` to `rounds` of
   `egm-review.json` (creating `{"rounds": [...]}` when the file is missing) and starts round 1.
2. When the last entry after the last reset has the outcome `waiting`, it exits with status 4 and the message:
   "The EGM review of <change> has a round without an answer (run <run>). Answer it first:
   awf resume <run> --from check --input egm_decision=<answer>, with proceed, revise or abandon."
3. Otherwise the round is 2 when the last entry after the last reset has the outcome `revise`, and 1 in every other
   case: no file, no `rounds`, `clean`, `accepted`, `abandoned`, or a reset.

It then clears `.awf/status/egm/` and writes the round to `.awf/status/egm/round`. `init` takes
`init <change> [<reset>] [<run>]`, `reset` being `true` or `false` (default `false`).

**The routes of `flow-review.yaml`.** A single `on_failure` carries one status, and the `decided` step ends with an
unconditional `goto`, so both new exits get a transition to a step whose only job is to fail with the message:

```yaml
  init:
    command: bash {{.awf.scripts_dir}}/egm-review.sh init {{.inputs.change}} '{{.inputs.egm_reset}}' {{.workflow.ID}}
    on_success: check
    transitions:
      - when: 'states.init.ExitCode == 4'
        goto: init_stopped
    on_failure: {message: "Invalid input, or EGM missing: see the output of the init step.", status: 2}

  init_stopped:
    type: step
    command: exit 4
    on_failure: {message: "{{.states.init.Stderr}}", status: 4}

  decided:
    transitions:
      - when: 'states.decided.ExitCode == 2'
        goto: decided_stopped
      - when: 'inputs.egm_decision == "proceed"'
        goto: done
      - goto: declined

  decided_stopped:
    type: step
    command: exit 2
    on_failure: {message: "{{.states.decided.Stderr}}", status: 2}
```

The input `egm_reset` is `type: string`, `default: "false"`. The description of the workflow names the status 4, the
history `rounds`, the input `egm_reset` and the recording in every mode. Its version moves to 1.4.0.

**What round 2 changes in the answers.** `ask` reads `.awf/status/egm/round`. In round 2 it passes
`--options proceed,abandon` without `--recommended`, and the question reads: "Round 2 of the EGM review of <change>,
after a revise, found <n> blocking issue(s), listed in .awf/status/egm/review.md. Proceed to acceptance with these
findings, or abandon the change?" `decided` runs after `on_proposal_branch` and reads the round from the last entry of
`rounds`. On `revise` in round 2 it exits with status 2, before any write, with the message: "The change <change> is
in its second review round after a revise. Answer proceed to accept it with the remaining findings for a follow-up
change, or abandon to drop or split it." The outcome `revise` thus never ends a round 2, and no third round starts.

**The reset.** No command of the plugin passes `egm_reset`, and `review.md` says so in its guardrails. A person types
`--input egm_reset=true` to review a change from the start, for example after a change of scope.

Two rounds: the second one reviews the fixes with the findings of the first in hand; a third one would review fixes of
fixes, where the loop starts again.

### D4. The reviewer brief of round 2

`brief` reads `.awf/status/egm/round`. In round 2 it appends, after the list of files:

- the heading "Findings of round 1", then the findings of `egm-review.json`, one line each in the format of
  `findings all`, then the rule: "A finding that round 1 raised and the fixes addressed is not raised again, unless the
  fix itself is wrong.";
- the heading "Changes since round 1", then `git diff <commit> -- <files>` in a fenced block, where `<commit>` is the
  `commit` of the last entry of `rounds` and `<files>` the paths that `change_files <change> all` prints. That list
  holds `proposal.md`, `design.md`, the specs and `tasks.md` only, so `egm-review.*` stays out of the diff. The diff runs
  against the working tree, so uncommitted edits appear. When `git cat-file -e <commit>` fails, the brief says "The
  commit of round 1 is not in this clone: no diff." and goes on.

The findings are read before `report` of round 2 rewrites `egm-review.json`, since every reviewer runs before `report`.
No check of `save` depends on the diff.

### D5. `/flow:brainstorm`

`brainstorm.md` step 4 adds these differences to the skill `egm-brainstorm`:

- A round is one launch of the six reviewers, in Step 2 of the skill.
- Before the first round, `/flow:brainstorm` writes the idea to `.awf/briefs/<change>.md` under a heading `Hypothesis`,
  followed by the line `Review rounds: 0`. When the file exists, it reads the count from it and keeps the file. The
  reviewers read that file, so a finding on the idea can quote it.
- The prompt of each reviewer asks for the confidence and the evidence of D1.
- Before acting on a finding, `/flow:brainstorm` looks up its quote with `Grep`. A finding whose quote is not found
  counts as `inferred`. Only a `verified` finding can change the direction of the brief; the others go to a section
  `Later`.
- In Step 2.4 it writes the brief from the template of the skill, and keeps `Hypothesis`, the line of rounds increased
  by one, and `Later` above `Overview`. Out-of-scope items go to `Out-of-Scope Non-Goals` of the template.
- After the second round, it skips Step 3 and leaves out the option `Continue refining` of Step 4.

`/flow:propose` reads neither `Later` nor `Out-of-Scope Non-Goals` as a requirement. The allowed tools of
`brainstorm.md` already hold `Grep` and `Write(.awf/briefs/**)`.

### Alternatives considered

| Alternative | Why it is rejected |
|---|---|
| Count the rounds in `decide` | A fresh run from `/flow:resolve` starts at `init` and reaches `decide` only on resume, so the limit would never apply to the run that matters. |
| Record a decision per finding, with ids, and have `flow-resolve` skip contested ones | Decisions were lost when no fix was approved, ids repeated after a reset, and `flow-resolve` would need new inputs. Carrying round 1 in the brief gives the reviewers the same context with no new state. |
| Block round 2 only on lines the fixes added | It adds nothing the round limit does not give, and on an empty diff it turned every Blocker into a Major. |
| A lead keeps the severity `Blocker` with a flag | Every existing filter on `Blocker` (`count`, `findings blocking`, the route to `ask`) would need the flag, and one missed filter sends a lead to `flow-update`. A severity of its own needs no change to the filters. |
| Ask for evidence in the prompt only | A passage cited from memory reads right; only a lookup in the file tells it apart. |
| Allow a third round | It would review fixes of fixes, where the loop described in the proposal starts again. A person who needs it resets the review. |
| Record `rounds` in `.awf/status/` only | `.awf/status/` is ignored by git and cleared by `init`; a fresh clone or a cleared folder would restart the count. |

## Risks / Trade-offs

- [In round 2, a valid Blocker on a fix leaves only `proceed` or `abandon`] → A person who wants one more fix resets the
  review with `egm_reset=true`, which starts a full round 1.
- [The 20-character minimum of a quote has no measurement behind it] → It is one constant in `save`; revise it after
  use.
- [A review run on the base branch has no history, so no limit] → `review.md` runs `flow-review` on the base branch only
  when no worktree `.worktrees/propose-<change>` exists, as today.
- [In a local run, `egm-review.json` stays uncommitted until the next commit of the flow; discarding the changes of the
  worktree loses the history, and the next review is round 1] → `review.md` names the file and says that the next
  commit of the flow records it.
- [The guardrail on `egm_reset` is a rule of `review.md`: its allowed tools cover `awf run openspec-tdd/flow-review`
  with any input] → `scripts/claude-plugin.test.mts` checks that no command passes `egm_reset`.
- [When `/flow:resolve` approves no fix, its step 6 still runs round 2 on an unchanged change] → The round offers
  `proceed` and `abandon` on the same findings, with an empty diff in the brief; no extra round follows.
- [A change already under review has no `rounds`] → Its next review is round 1, which is the behaviour before this
  change.
- [A reviewer path such as `../../etc/passwd` makes `save` read outside the repository] → `save` treats an absolute
  path or a `..` segment as not found, before any read.
- [The recorded reviewer answers of the existing `flow-review` tests in `scripts/egm-review.test.mts` carry no
  `confidence`, so `save` turns their Blockers into leads and the tests that expect `waiting` fail] → Task 2.1 gives
  them `confidence` `verified`, a quote of a fixture file of the change and a `failure`, in the same slice as the
  checks.
- [The project has no `.awf/languages.yaml`, so `/flow:apply` has no registry for the `[ts]` slices of `tasks.md`] →
  `/flow:setup` proposes the registry before the apply phase; the slices name `ts` because the tests are
  `scripts/*.test.mts` run by `node --test`, and carry the level of the Test strategy for a registry that declares
  `levels`.

## Migration Plan

One pack release, 0.14.0, carries D1 to D4: `version` in `manifest.yaml`, `PACK_VERSION` in
`claude-plugin/scripts/setup.sh`, `flow-review.yaml` 1.4.0 (new input, new exit status), `egm-reviewer.yaml` 1.0.1
(description only). The plugin flow moves to 0.8.0 with `review.md` and `brainstorm.md` (D5). Existing changes need no
migration: without `rounds`, a review is round 1. Rollback is the previous release; an `egm-review.json` with `rounds`
stays readable by it, which ignores the field.

## Test strategy

The tests are `node:test` suites that run `egm-review.sh` in a temporary git repository with recorded reviewer
answers. A test that runs the script alone is **functional**: it proves a use case of the script with no agent and no
awf. A test that runs `awf run` is **integration**: it proves the routes of `flow-review.yaml` against the real awf, and
is skipped when awf is not installed, like the existing ones.

| Scenario | Level | Why |
|---|---|---|
| The prompt describes the evidence | functional | `brief` output and `prompts/egm-review.md` are text a test reads. |
| An unsourced Blocker; A finding without confidence | functional | `save` on a recorded answer, read back from `<reviewer>.json`. |
| An inferred Blocker; A verified Blocker without failure | functional | Same. |
| The quote is found at other lines; White space differs; The quote is not in the file; The file does not exist; The quote is too short; A verified Major whose quote is absent | functional | `save` against fixture files of the temporary repository. |
| A path that leaves the repository | functional | `save` with a file placed next to the temporary repository. |
| A report with a lead and a downgrade; Leads stay out of the counts | functional | `report` on stored findings, read from `review.md` and `flow-review.json`. |
| Every Blocker downgraded | integration | The end state `done` is a route of `flow-review.yaml`. |
| A lead marked Blocker by its reviewer | functional | `findings blocking` and `findings all` on stored findings. |
| A local run in the worktree of the change; A Susan run; The base branch | functional | `report` with and without `NEXUS_AGENT_RUN_ID`, on a branch and on `main`, checking files and `git log`. |
| A round answered revise; A rewrite keeps the history | functional | `report` then `decided revise`, read from `egm-review.json`. |
| After a revise; After a clean or accepted round; Without history | functional | `init` on a fixture `egm-review.json`, read from `.awf/status/egm/round`. |
| A new run on a waiting round | functional for `init` (exit 4, message, files kept); integration for the status 4 of the run | The status comes from the route `init_stopped`. |
| A reset after a revise in round 2 | functional | `init <change> true <run>` on a fixture. |
| Round 2 with uncommitted fixes; Round 1 | functional | `brief` in a temporary repository with a commit and an uncommitted edit. |
| The question of round 2 | functional | `ask` with the default `commands.sh ask`, which prints the options. |
| Revise in round 2 | functional for `decided` (exit 2, message, `rounds` unchanged); integration for the status 2 of the run | The status comes from the route `decided_stopped`. |
| The idea is written to the concepts brief; The reviewers of an idea give their evidence; Only a found quote changes the direction; The brief keeps the hypothesis; Two rounds at most | functional | `/flow:brainstorm` is a command text; `scripts/claude-plugin.test.mts` checks that `brainstorm.md` holds `Hypothesis`, `Review rounds`, `confidence`, `Later`, `Continue refining` and the stop after the second round. |
