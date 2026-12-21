# Design

## Context

See `proposal.md`, Why, for the loop this change ends. The current state that shapes the approach:

- `flow-review` (`workflows/flow-review.yaml`, version 1.3.0) runs the steps `init`, `check`, `reviewers`, `report`,
  `ask` and `decided`. `awf resume <run> --from check` restarts a stopped run at `check`, so `init` runs once per run.
  `revise` ends the run in `declined`; `/flow:resolve` applies the fixes through `flow-resolve` and `flow-update`, then
  starts a fresh `flow-review` run.
- `scripts/egm-review.sh` holds every step. `save` checks only the shape of a reviewer's answer
  (`{"findings":[{severity, scope, finding, recommendation}]}`); `report` writes `.awf/status/egm/review.md` and
  `.awf/status/flow-review.json`; `record` writes `egm-review.json` and `egm-review.md` in the change only in a **Susan
  run**, and commits them. A Susan run is a disposable fresh clone of the project, with `NEXUS_AGENT_RUN_ID` set, whose
  branch is pushed at the end (README, [Run the workflows in a Susan run](../../../README.md#run-the-workflows-in-a-susan-run)).
- The `decided` step of `flow-review.yaml` ends with an unconditional `goto: declined`, and `init` has one
  `on_failure` with status 2. awf exits with code 3 for every failed run (`review.md` step 5), and its output names the
  terminal state the run ended in (`terminal failure state: declined`), so a caller tells failures apart by the state
  and the message, not by the exit code of a step.
- `flow.sh commit` stages with `git add -A` (`scripts/flow.sh:313`), and the `scope` gate of `update` and `accept`
  allows any file under `openspec/changes/<change>/`, so a file left there by a review joins the next commit of the
  flow.
- `/flow:brainstorm` follows the skill `egm-brainstorm` of the EGM plugin and launches six reviewers with `Agent`,
  outside any workflow.

Terms used below:

- a **round** is one `flow-review` run that reaches `report` with the answers of all seven reviewers;
- a **lead** is a finding without evidence, listed apart and counted neither as a Blocker nor as a Major;
- a **downgrade** is the change of a Blocker into a Major by `save`, with its reason;
- a **local run** is a run without `NEXUS_AGENT_RUN_ID`;
- the **concepts brief** is `.awf/briefs/<change>.md`, the file that `/flow:brainstorm` writes and `/flow:propose`
  drafts the change from;
- the **commit of a round** is `git rev-parse HEAD` at `report` time, the value that `write_status` writes as `commit`
  in `flow-review.json` and that `/flow:accept` compares with `HEAD`.

## Goals / Non-Goals

**Goals:**

- The checks of a finding run in `save`, a script step, so they hold whatever the reviewer agent answers.
- The round count lives in a file of the change, so a fresh run, a fresh clone and `/flow:resolve` all read it.
- Only the steps `init`, `brief`, `ask` and `decided` read the round count; `report` reads it through `write_status`.

**Non-Goals:**

- No change to the steps of `workflows/egm-reviewer.yaml`, nor to the arguments of `save`.
- No change to `flow-resolve`, `flow-update`, `flow-accept` or `/flow:resolve`.
- No new value of `status` in `flow-review.json`: Susan reads only that field.
- No new input of `flow-review`.

## Decisions

The round limit (D3) and the findings of round 1 in the reviewer brief of round 2 (D4) are the main fix: they bound the
loop and give the reviewers of round 2 what round 1 found. The quote check of D2 is a cheap filter against Blockers
cited from memory; it does not judge a finding.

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

A `confidence` that is absent or not one of the three values counts as `inferred`. A Blocker also needs `failure`: the
case that goes wrong, as an input and what follows. A gap ("the spec does not handle X") is quoted through the passage
where it belongs, for example the requirement that lacks the scenario. `evidence.path` is relative to the root of the
repository. The reviewers keep `Read`, `Grep` and `Glob` only, so their evidence is always a file of the repository.

`prompts/egm-review.md` replaces its JSON example with the one above and adds the table, the 20-character minimum and
the rule on `failure`. `skills/egm-reviewer/SKILL.md` adds to its Job: "Give each finding its confidence and evidence,
as the prompt describes; a Blocker without a verified quote and a failure case is reported as a Major."
`egm-review.sh brief` changes its line on the Output Format to name the fields `confidence`, `evidence` and `failure`
next to `severity`, `scope`, `finding` and `recommendation`.

### D2. Checks of `save` and how a finding is stored

The shape check stays as it is: `findings` is an array, each `severity` is `Blocker`, `Major` or `Nit`, each `finding`
is a string. An answer whose `confidence` or `evidence` has any other value or type passes it; `Lead` exists only after
`save`.

`save` then checks each finding, in this order, and stops at the first rule that applies:

1. `confidence` is `unsourced`: severity `Lead`, plus `"lead": {"from": <severity>}`.
2. A Blocker whose `confidence` is not `verified` (`inferred`, absent, or any other value): severity `Major`, plus
   `"downgraded": {"from": "Blocker", "reason": "no verified evidence"}`. A `verified` Blocker without a non-empty
   string `failure`: severity `Major`, plus `"downgraded": {"from": "Blocker", "reason": "no failure case"}`.
3. A `verified` finding, its evidence checked in this order:
   - `evidence` is not an object with a string `path` and a string `quote`: `quote not found`. jq reads them with
     `(.evidence | objects | .path | strings) // ""` and `(.evidence | objects | .quote | strings) // ""`, so a string
     or a number in `evidence` gives an empty value and no jq error.
   - The quote, normalised as below and trimmed, is shorter than 20 characters: `quote too short`.
   - `evidence.path` is absolute, holds a `..` segment, starts with `.awf/`, matches `openspec/changes/*/egm-review.*`,
     or names no regular file: `quote not found`, and `save` reads no file for it.
   - The normalised quote is absent from the normalised file: `quote not found`.

   A Blocker then becomes a Major with `downgraded` and that reason; a Major or a Nit gets `confidence` `inferred` and
   keeps its severity.

A finding that no rule changes is stored as the reviewer gave it, so a verified Blocker whose quote is found keeps its
exact JSON.

**The normalisation.** In the quote and in the file, `save` removes every `*` and backtick, then collapses each run of
white space to one space: `tr -d` on `*` and the backtick, then `tr -s '[:space:]' ' '`. It then searches the normalised file with
`grep -qF -e "$quote"`; `-e` keeps a quote that starts with `-`, such as `- [ ] 2.1 ...`, from reading as an option.
`lines` serves only for display. A reviewer quotes the rendered text of a passage as often as its source, so the
Markdown markers of emphasis and code are left out of both sides.

**The excluded paths.** A path outside the repository counts as not found, so a reviewer answer never makes `save` read
a file outside the repository. `.awf/` holds the answers of the other reviewers and the report of the round, and
`egm-review.json` and `egm-review.md` hold the findings of the previous round: a quote taken there shows that a
reviewer read a finding, not that the change holds the passage.

With its own severity, a lead stays out of every filter on `Blocker`, `Major` or `Nit`: `count`, the per-severity
sections of `report`, and `findings blocking`. The map of labels gains `Lead: "note (lead)"`. `report` adds a section
`Leads` after `Nit`, and appends ` Downgraded from Blocker: <reason>.` to the scope line of each downgraded finding.
The findings written to `egm-review.json` carry `lead` and `downgraded` when the stored finding has them.

`write_status` adds to `flow-review.json`: `round` (from `.awf/status/egm/round`, else the `round` of the entry of
`rounds` in `egm-review.json` whose `run` is the run, else 1), `leads` (`count Lead`) and `downgraded` (the number of
stored findings with `downgraded`). `commit` keeps its value, `git rev-parse HEAD`. `blockers` is `count Blocker` after
the checks, and `report` exits with 10, the route to `ask`, only when it is above zero.

### D3. Two rounds at most after a `revise`

**The history.** `openspec/changes/<change>/egm-review.json` gains `rounds`, one entry per round:
`{"round": 1, "commit": "4f2c9a1e8b7d6c5a4f3e2d1c0b9a8f7e6d5c4b3a", "run": "b12034b4-...", "outcome": "waiting"}`.
`commit` is the commit of the round, the `commit` of `flow-review.json` (Context, Terms).

`record <change> <filter>` reads the existing `rounds` (`[]` when the file or the field is missing), applies the filter
with `jq --argjson round <round> --arg commit <commit> --arg run <run>`, the three values read from the
`flow-review.json` that `write_status` writes just before, and writes the result as `rounds` in the new
`egm-review.json`, in both of its branches (fresh findings, or a resumed run in a fresh clone). The filters are:

- `report`: `. + [{round: $round, commit: $commit, run: $run, outcome: "waiting"}]`, or `"clean"` in place of
  `"waiting"` when no Blocker is left;
- `decided`: `map(if .run == $run then .outcome = "accepted" else . end)`, with `"revise"` or `"abandoned"` in place of
  `"accepted"` for those answers.

Only `report` and `decided` change `rounds`. A person who deletes `rounds` from `egm-review.json` starts the review
again from round 1: `init` then finds no history.

**Where the history lives.** `record` writes `egm-review.json` and `egm-review.md` when `git branch --show-current`
prints a branch other than `${BASE_BRANCH:-main}`, in every mode; outside a git work tree or on a detached `HEAD` it
writes nothing, like on the base branch. A Susan run commits them alone, as today. A local run stops after the write: the
files stay uncommitted in `.worktrees/propose-<change>`, and the next `flow.sh commit` of the flow takes them along.
`HEAD` does not move during the review, so the `commit` that `flow-accept` compares stays valid. On the base branch
`record` writes nothing and prints why, as today, so a review there has no history and no limit (Risks).

**What `init` does**, after `on_proposal_branch` and the checks it already makes, and before it clears
`.awf/status/egm/`. Steps 1 and 2 apply only on a branch where `record` writes; on any other branch, and outside a git
work tree, the round is 1.

1. When the last entry of `rounds` has the outcome `waiting`, it exits with code 4, keeps `.awf/status/egm/`, and
   prints on stderr: "The EGM review of <change> has a round without an answer (run <run>). Answer it first: awf
   resume <run> --from check --input egm_decision=<answer>, with <answers>. If that run can no longer be resumed,
   delete rounds from openspec/changes/<change>/egm-review.json to start the review again from round 1."
   `<answers>` is `proceed or abandon` when that entry has the round 2, and `proceed, revise or abandon` otherwise.
2. Otherwise the round is 2 when the last entry of `rounds` has the outcome `revise`, and 1 in every other case: no
   file, no `rounds`, `clean`, `accepted` or `abandoned`.

It then clears `.awf/status/egm/` and writes the round to `.awf/status/egm/round`. `init` keeps its argument
`init <change>`.

**What round 2 changes in the answers.** `ask` reads `.awf/status/egm/round`. In round 2 it passes
`--options proceed,abandon` without `--recommended`, and the question reads: "Round 2 of the EGM review of <change>,
after a revise, found <n> blocking issue(s), listed in .awf/status/egm/review.md. Proceed to acceptance with these
findings, or abandon the change?"

`decided` runs after `on_proposal_branch`. It reads the round from `.awf/status/egm/round`; in a fresh clone, where that
file is missing, from the `round` of the entry of `rounds` whose `run` is the resumed run, else 1. Before any write, it
exits with code 4 in two cases:

- the entry of `rounds` whose `run` is the resumed run exists and is not the last entry (a stale resume), with the
  message: "The run <run> answers an older round of the EGM review of <change>: run <last run> reviewed the change after
  it. Answer the last round, or run flow-review again.";
- the answer is `revise` in round 2, with the message: "The change <change> is in its second review round after a
  revise. Answer proceed to accept it with the remaining findings for a follow-up change, or abandon to drop or split
  it."

When no entry has the resumed run (a review on the base branch, or a history deleted since), the filter of `decided`
changes nothing in `rounds`. The outcome `revise` never ends a round 2, and no third round starts.

**The routes of `flow-review.yaml`.** Exit code 4 of `init` and of `decided` routes to a terminal state of its own,
whose message is the stderr of the step, like `waiting` shows the output of `ask`. `init` takes the form of `report`,
transitions on its exit codes and an `on_failure` for the others:

```yaml
  init:
    type: step
    command: bash {{.awf.scripts_dir}}/egm-review.sh init {{.inputs.change}}
    transitions:
      - when: 'states.init.ExitCode == 0'
        goto: check
      - when: 'states.init.ExitCode == 4'
        goto: init_stopped
    on_failure: {message: "Invalid input, or EGM missing: see the output of the init step.", status: 2}

  decided:
    type: step
    command: bash {{.awf.scripts_dir}}/egm-review.sh decided {{.inputs.change}} {{.workflow.ID}} '{{.inputs.egm_decision}}'
    transitions:
      - when: 'states.decided.ExitCode == 4'
        goto: decided_stopped
      - when: 'inputs.egm_decision == "proceed"'
        goto: done
      - goto: declined

  init_stopped:
    type: terminal
    status: failure
    message: "{{.states.init.Stderr}}"

  decided_stopped:
    type: terminal
    status: failure
    message: "{{.states.decided.Stderr}}"
```

**What a caller observes.** awf exits with 3, as for every failed run; its output names the terminal state
`init_stopped` or `decided_stopped` and prints the message above. `review.md` step 5 recognises each state by its name:

- `init_stopped`: it shows the message, asks the person for `proceed`, `revise` or `abandon` on the run the message
  names, and resumes that run with the answer. When the resume fails because the run can no longer be resumed, it shows
  the deletion of `rounds` that the message gives; the person makes that edit, since `review.md` writes no file.
- `decided_stopped`: it shows the message and, for a `revise` in round 2, puts the question again with `proceed` and
  `abandon` only; for a stale resume, it runs `flow-review` again.

The description of the workflow names the two terminal states, the history `rounds`, the deletion that starts the
review again and the recording in every mode. Its version moves to 1.4.0.

Two rounds: the second one reviews the fixes with the findings of the first in hand; a third one would review fixes of
fixes, where the loop starts again.

### D4. The reviewer brief of round 2

`brief` reads `.awf/status/egm/round`. In round 2 it appends, after the list of files:

- the heading "Findings of round 1", then the findings of `.findings // []` in `openspec/changes/<change>/egm-review.json`,
  one line each, then the rule: "A finding that round 1 raised and the fixes addressed is not raised again, unless the
  fix itself is wrong.". The lines come from a helper `format_findings`, which reads a JSON array of findings on stdin
  and prints the lines of `findings all`; `op_findings` calls the same helper. `brief` never reads `.awf/status/egm/`,
  which holds the answers of the reviewers of the current round;
- the heading "Changes since round 1", then `git diff <commit> -- <files>` in a fenced block, where `<commit>` is the
  `commit` of the last entry of `rounds` and `<files>` the paths that `change_files <change> all` prints. That list
  holds `proposal.md`, `design.md`, the specs and `tasks.md` only, so `egm-review.*` stays out of the diff. The diff runs
  against the working tree, so uncommitted edits appear. When `git cat-file -e <commit>` fails, the brief says "The
  commit of round 1 is not in this clone: no diff." and goes on.

The findings are read before `report` of round 2 rewrites `egm-review.json`, since every reviewer runs before `report`.
No check of `save` depends on the diff.

### D5. `/flow:brainstorm`

`brainstorm.md` step 4 follows the skill `egm-brainstorm` of the EGM plugin, `<EGM>/skills/egm-brainstorm/SKILL.md`. Two
of its steps change:

- Step 3, "Interactive Iteration & Refinement Loop", runs Steps 1 and 2 again to refine the brief.
- Step 4, "Finalize & Handoff", ends with a question whose options include `Continue refining concepts_brief.md in
  ideation mode`, which returns to Step 3.

`brainstorm.md` step 4 adds these differences:

- A round is one launch of the six reviewers, in Step 2 of the skill.
- The concepts brief holds the line `Review rounds: N` right below its title. A missing file, or a file without that
  line, counts as 0. Each time Step 2 writes the brief, the line takes the count plus one.
- When `/flow:brainstorm` starts and the brief already reads `Review rounds: 2`, it launches no reviewer and points to
  `/flow:propose <change>`.
- After the second round, it skips Step 3, leaves out the option `Continue refining` of Step 4, and points to
  `/flow:propose <change>`.

The allowed tools of `brainstorm.md` already hold `Read` and `Write(.awf/briefs/**)`.

## Alternatives considered

| Alternative | Why it is rejected |
|---|---|
| Count the rounds in `decide` | A fresh run from `/flow:resolve` starts at `init` and reaches `decide` only on resume, so the limit would never apply to the run that matters. |
| Record a decision per finding, with ids, and have `flow-resolve` skip contested ones | Decisions were lost when no fix was approved, and `flow-resolve` would need new inputs. Carrying round 1 in the brief gives the reviewers the same context with no new state. |
| Block round 2 only on lines the fixes added | It adds nothing the round limit does not give, and on an empty diff it turned every Blocker into a Major. |
| A lead keeps the severity `Blocker` with a flag | Every existing filter on `Blocker` (`count`, `findings blocking`, the route to `ask`) would need the flag, and one missed filter sends a lead to `flow-update`. A severity of its own needs no change to the filters. |
| Ask for evidence in the prompt only | A passage cited from memory reads right; only a lookup in the file tells it apart. |
| An absent confidence makes a lead | A reviewer that drops the new fields (an older prompt, a persona whose output format wins) would turn every Blocker into a lead, listed apart and easy to miss. As `inferred`, it stays a Major in the report. |
| Allow a third round | It would review fixes of fixes, where the loop described in the proposal starts again. A person who needs it deletes `rounds`. |
| An input `egm_reset` that starts again from round 1 | Any command could pass it, and only a rule of `review.md` would keep the plugin from doing so. Deleting `rounds` is an edit of a file of the change, visible in the diff of the next commit. |
| Record `rounds` in `.awf/status/` only | `.awf/status/` is ignored by git and cleared by `init`; a fresh clone or a cleared folder would restart the count. |
| Stop with an `on_failure` status of `init` and `decided` | awf exits with 3 for every failed run, so a status of the step reaches no caller; the name of a terminal state does. |

## Risks / Trade-offs

- [In round 2, a valid Blocker on a fix leaves only `proceed` or `abandon`] → A person who wants one more fix deletes
  `rounds` from `egm-review.json`, which starts a full round 1.
- [A person deletes `rounds` to escape the limit] → The deletion is an edit of a file of the change, in the diff of the
  next commit of the flow; the limit bounds the flow, not a person.
- [A reviewer drops the new fields, so its Blockers carry no `confidence`] → They count as `inferred` and become Majors
  with the reason `no verified evidence`, listed in the report; the run does not block on them. The reviewer brief and
  the prompt name the fields, and task 2.1.1 tests an answer in the old shape and one with `"confidence": "high"`.
- [The 20-character minimum of a quote has no measurement behind it] → It is one constant in `save`; revise it after
  use.
- [A review run on the base branch has no history, so no limit] → `review.md` runs `flow-review` on the base branch only
  when no worktree `.worktrees/propose-<change>` exists, as today.
- [In a local run, `egm-review.json` stays uncommitted until the next commit of the flow; discarding the changes of the
  worktree loses the history, and the next review is round 1] → `review.md` names the file and says that the next
  commit of the flow records it.
- [When `/flow:resolve` approves no fix, its step 6 still runs round 2 on an unchanged change] → The round offers
  `proceed` and `abandon` on the same findings, with an empty diff in the brief; no extra round follows.
- [A change already under review has no `rounds`] → Its next review is round 1, which is the behaviour before this
  change.
- [A reviewer path such as `../../etc/passwd` makes `save` read outside the repository, or a quote taken from
  `egm-review.md` passes for a passage of the change] → `save` treats an absolute path, a `..` segment, a path under
  `.awf/` and `openspec/changes/*/egm-review.*` as not found, before any read.
- [A quote copied from rendered Markdown loses its `*` and backticks] → The lookup removes them from both texts; a
  quote that differs in any other character is not found, and its Blocker stays visible as a Major.
- [The recorded reviewer answers of the existing `flow-review` tests in `scripts/egm-review.test.mts` carry no
  `confidence`, so `save` turns their Blockers into Majors and the tests that expect `waiting` fail] → Task 2.1.1 gives
  `BLOCKER` `confidence` `verified`, a quote of the fixture proposal and a `failure`, in the same slice as the checks.
- [The project has no `.awf/languages.yaml`, so `/flow:apply` has no registry for the `[ts]` slices of `tasks.md`] →
  `/flow:setup` proposes the registry before the apply phase; the slices name `ts` because the tests are
  `scripts/*.test.mts` run by `node --test`, and carry the level of the Test strategy for a registry that declares
  `levels`.

## Migration Plan

One pack release, 0.14.0, carries D1 to D4: `version` in `manifest.yaml`, `PACK_VERSION` in
`claude-plugin/scripts/setup.sh`, `flow-review.yaml` 1.4.0 (two terminal states), `egm-reviewer.yaml` 1.0.1
(description only). The plugin flow moves to 0.8.0 with `review.md` and `brainstorm.md` (D5). Existing changes need no
migration: without `rounds`, a review is round 1. Rollback is the previous release; an `egm-review.json` with `rounds`
stays readable by it, which ignores the field.

## Test strategy

The tests are `node:test` suites that run `egm-review.sh` in a temporary project with recorded reviewer answers. A test
that runs the script alone is **functional**: it proves a use case of the script with no agent and no awf. A test that
runs `awf run` is **integration**: it proves the routes of `flow-review.yaml` against the real awf, and is skipped when
awf is not installed, like the existing ones. The tests of `init`, `decided` and the stops use a `runProject()`
repository switched to `docs/propose-demo`, where `record` writes.

| Scenario | Level | Why |
|---|---|---|
| The prompt describes the evidence | functional | `brief` output and `prompts/egm-review.md` are text a test reads. |
| An unsourced Blocker; A Major without confidence | functional | `save` on a recorded answer, read back from `<reviewer>.json`. |
| An inferred Blocker; A Blocker in the old shape; A Blocker with an unknown confidence; A verified Blocker without failure | functional | Same. |
| The quote is found at other lines; White space differs; A quote that starts with a task box; A quote with Markdown markup; The quote is not in the file; The file does not exist; The quote is too short; A verified Major whose quote is absent | functional | `save` against fixture files of the temporary project. |
| A path that leaves the repository; A quote taken from the recorded review | functional | `save` with a file placed next to the temporary project, and with a fixture `egm-review.md`. |
| Evidence that is not an object | functional | `save` on a recorded answer whose `evidence` is a string. |
| A report with a lead and a downgrade; Leads stay out of the counts | functional | `report` on stored findings, read from `review.md` and `flow-review.json`. |
| Every Blocker downgraded | integration | The end state `done` is a route of `flow-review.yaml`. |
| A lead marked Blocker by its reviewer | functional | `findings blocking` and `findings all` on stored findings. |
| A local run in the worktree of the change; A Susan run; The base branch | functional | `report` with and without `NEXUS_AGENT_RUN_ID`, on a branch and on `main`, checking files and `git log`. |
| A round answered revise; A rewrite keeps the history | functional | `report` then `decided revise`, read from `egm-review.json`. |
| A stale resume | functional | `decided` on a seeded `rounds` whose entry for the run is not the last: exit 4, message, files unchanged. |
| After a revise; After a clean or accepted round; Without history; On the base branch | functional | `init` on a seeded `egm-review.json`, read from `.awf/status/egm/round`. |
| A new run on a waiting round | functional for `init` (exit 4, message, files kept); integration for the terminal state `init_stopped` and its message in the output of awf | The state comes from the route of `flow-review.yaml`. |
| Round 2 with uncommitted fixes; Round 1; The answers of the current round stay out | functional | `brief` in a temporary repository with a commit, an uncommitted edit and a stored `zoom-out.json`. |
| The question of round 2 | functional | `ask` with the default `commands.sh ask`, which prints the options. |
| Revise in round 2 | functional for `decided` (exit 4, message, `rounds` unchanged); integration for the terminal state `decided_stopped` and its message in the output of awf | The state comes from the route of `flow-review.yaml`. |
| The brief after the first round; A brief already reviewed once; The end of the second round; A brief reviewed twice | functional | `/flow:brainstorm` is a command text; `scripts/claude-plugin.test.mts` checks that `brainstorm.md` holds `Review rounds: `, `Step 3`, `Continue refining` and `/flow:propose`. |
