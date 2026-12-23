# egm-review Specification

## Purpose

The EGM review of a drafted OpenSpec change by `flow-review`: the evidence each finding carries, the checks that keep a
finding without evidence from blocking, the report, and the recorded rounds that end the review after one more round
following a `revise`.

## Requirements

### Requirement: A finding carries its confidence and evidence
The JSON object of a reviewer SHALL accept, per finding, `confidence` (`verified`, `inferred` or `unsourced`), `evidence` and `failure`. A `verified` finding gives `evidence.path`, `evidence.lines` and an exact `evidence.quote` of at least 20 characters; a Blocker also gives `failure`, the case that fails. The reviewer brief and the prompt SHALL describe these fields, the 20-character minimum and the rule on `failure`.

#### Scenario: The prompt describes the evidence
- **WHEN** `egm-review.sh brief <change> <reviewer>` runs and the reviewer agent receives `prompts/egm-review.md`
- **THEN** the text names `confidence` with its three levels, `evidence` with `path`, `lines` and `quote`, the minimum of 20 characters of a quote, and `failure` as required for a Blocker

### Requirement: Only an unsourced finding becomes a lead
`egm-review.sh save` SHALL store a finding whose `confidence` is `unsourced` with the severity `Lead` and `"lead": {"from": <severity given by the reviewer>}`. A `confidence` that is absent or not one of `verified`, `inferred` and `unsourced` SHALL count as `inferred`. A finding that no check changes SHALL be stored as the reviewer gave it.

#### Scenario: An unsourced Blocker
- **WHEN** a reviewer returns a Blocker with `confidence` `unsourced`
- **THEN** `.awf/status/egm/<reviewer>.json` holds that finding with the severity `Lead` and `"lead": {"from": "Blocker"}`

#### Scenario: A Major without confidence
- **WHEN** a reviewer returns a Major without `confidence`
- **THEN** the stored finding is the Major as the reviewer gave it, without `lead`

### Requirement: A Blocker without verified evidence or failure case becomes a Major
`egm-review.sh save` SHALL store a Blocker whose `confidence` is not `verified` as a Major with `"downgraded": {"from": "Blocker", "reason": "no verified evidence"}`, and a `verified` Blocker without a non-empty `failure` as a Major with the reason `no failure case`.

#### Scenario: An inferred Blocker
- **WHEN** a reviewer returns a Blocker with `confidence` `inferred`
- **THEN** the stored finding has the severity `Major` and `"downgraded": {"from": "Blocker", "reason": "no verified evidence"}`

#### Scenario: A Blocker in the old shape
- **WHEN** a reviewer returns a Blocker with neither `confidence`, `evidence` nor `failure`
- **THEN** the stored finding is a Major with the reason `no verified evidence`, and the report lists it

#### Scenario: A Blocker with an unknown confidence
- **WHEN** a reviewer returns a Blocker with `"confidence": "high"`
- **THEN** the stored finding is a Major with the reason `no verified evidence`

#### Scenario: A verified Blocker without failure
- **WHEN** a reviewer returns a verified Blocker whose quote is in the file, without `failure`
- **THEN** the stored finding is a Major with the reason `no failure case`

### Requirement: The quote of a verified finding is looked up in its file
For a `verified` finding, `egm-review.sh save` SHALL remove `*` and backticks and collapse each run of white space to one space in the quote and in the file `evidence.path`, then search the quote in the whole file with `grep -qF -e`. A quote under 20 characters once normalised gives `quote too short`; a missing file or a quote not found gives `quote not found`. A Blocker then becomes a Major with `downgraded`; a Major or a Nit becomes `inferred`.

#### Scenario: The quote is found at other lines
- **WHEN** a verified Blocker with `failure` quotes a passage that is in the file at other lines than `evidence.lines`
- **THEN** the stored finding stays a Blocker without `downgraded`

#### Scenario: White space differs
- **WHEN** a verified Blocker with `failure` quotes a passage whose line breaks and repeated spaces differ from the file
- **THEN** the stored finding stays a Blocker

#### Scenario: A quote that starts with a task box
- **WHEN** a verified Blocker with `failure` quotes `- [ ] 1.1 Export every order of the period`, a line of `tasks.md`
- **THEN** the stored finding stays a Blocker

#### Scenario: A quote with Markdown markup
- **WHEN** a verified Blocker with `failure` quotes `exports every order of the period` and the file reads ``exports **every** order of the `period` ``
- **THEN** the stored finding stays a Blocker

#### Scenario: The quote is not in the file
- **WHEN** a verified Blocker quotes a passage absent from the file
- **THEN** the stored finding is a Major with `"downgraded": {"from": "Blocker", "reason": "quote not found"}`

#### Scenario: The file does not exist
- **WHEN** a verified Blocker gives an `evidence.path` that no file of the repository has
- **THEN** the stored finding is a Major with the reason `quote not found`

#### Scenario: The quote is too short
- **WHEN** a verified Blocker gives a quote of 19 characters
- **THEN** the stored finding is a Major with the reason `quote too short`

#### Scenario: A verified Major whose quote is absent
- **WHEN** a verified Major quotes a passage absent from the file
- **THEN** the stored finding stays a Major with `confidence` `inferred`

### Requirement: The evidence path stays inside the reviewed files
`egm-review.sh save` SHALL treat as `quote not found`, and read no file for it, an `evidence.path` that is absolute, holds a `..` segment, starts with `.awf/` or matches `openspec/changes/*/egm-review.*`.

#### Scenario: A path that leaves the repository
- **WHEN** a verified Blocker gives `evidence.path` `../outside.md`, and that file exists next to the repository with the quoted passage
- **THEN** the stored finding is a Major with the reason `quote not found`

#### Scenario: A quote taken from the recorded review
- **WHEN** a verified Blocker quotes a passage of `openspec/changes/<change>/egm-review.md` and gives that file as `evidence.path`
- **THEN** the stored finding is a Major with the reason `quote not found`

### Requirement: Malformed evidence is not found
`egm-review.sh save` SHALL treat as `quote not found` a `verified` finding whose `evidence` is not an object with a string `path` and a string `quote`, and SHALL exit with 0 for it.

#### Scenario: Evidence that is not an object
- **WHEN** a reviewer returns a verified Blocker with `failure` and `"evidence": "see the proposal"`
- **THEN** `save` exits with 0 and the stored finding is a Major with the reason `quote not found`

### Requirement: The report lists leads and downgrades apart
`egm-review.sh report` SHALL count only `Blocker`, `Major` and `Nit` in their totals, list the leads in a section `Leads` after `Nit` with the label `note (lead)`, and show the reason of each downgraded finding.

#### Scenario: A report with a lead and a downgrade
- **WHEN** the stored findings hold one lead and one Major downgraded with the reason `quote not found`
- **THEN** `.awf/status/egm/review.md` has a section `Leads` after `Nit` holding the lead as `note (lead)`, and the Major shows `quote not found`

#### Scenario: Leads stay out of the counts
- **WHEN** the stored findings hold one Blocker and two leads marked Blocker by their reviewer
- **THEN** `flow-review.json` has `blockers` 1 and `leads` 2

### Requirement: The status file gives the round, leads and downgrades
`egm-review.sh report` SHALL write `round`, `leads` and `downgraded` in `.awf/status/flow-review.json`, next to `commit`, the output of `git rev-parse HEAD`. `blockers` SHALL count the Blockers left after the checks, and the run SHALL stop in `waiting` only when that count is above zero. The values of `status` do not change.

#### Scenario: Every Blocker downgraded
- **WHEN** every Blocker of a round is downgraded by `save`
- **THEN** `flow-review.json` has `blockers` 0, `downgraded` equal to their number and `status` `clean`, and the run ends in `done`

### Requirement: A lead is not a blocking finding
`egm-review.sh findings <change> blocking` SHALL leave out every lead; `egm-review.sh findings <change> all` SHALL list a lead with the label `note (lead)`. The recorded `egm-review.json` SHALL carry `lead` and `downgraded` in each finding that has them.

#### Scenario: A lead marked Blocker by its reviewer
- **WHEN** the only finding of a review is a lead with `"lead": {"from": "Blocker"}`
- **THEN** `findings <change> blocking` exits with status 3, and `findings <change> all` prints it as `note (lead)`

### Requirement: The review is recorded in the change outside the base branch
`flow-review` SHALL write `openspec/changes/<change>/egm-review.json` and `egm-review.md` on any branch other than the base branch, in a local run as in a Susan run. A Susan run SHALL commit them alone; a local run SHALL leave them uncommitted. On the base branch, on a detached `HEAD` and outside a git work tree, nothing SHALL be written in the change.

#### Scenario: A local run in the worktree of the change
- **WHEN** `flow-review` runs without `NEXUS_AGENT_RUN_ID` on `docs/propose-<change>`
- **THEN** `egm-review.json` and `egm-review.md` exist in the change and `HEAD` does not move

#### Scenario: A Susan run
- **WHEN** `flow-review` runs with `NEXUS_AGENT_RUN_ID` on `docs/propose-<change>`
- **THEN** a commit holds only `egm-review.json` and `egm-review.md`

#### Scenario: The base branch
- **WHEN** `flow-review` runs on `main`
- **THEN** no file of the change is written

### Requirement: The recorded review keeps the history of its rounds
`egm-review.json` SHALL hold `rounds`, kept across writes. `report` SHALL append `{round, commit, run, outcome}`, with the `commit` of `flow-review.json` and the outcome `clean` or `waiting`; `decided` SHALL set the outcome of the entry whose `run` is the resumed run to `accepted`, `revise` or `abandoned`. Without `rounds`, the review starts again from round 1.

#### Scenario: A round answered revise
- **WHEN** a round reports a Blocker, then the run resumes with `egm_decision=revise`
- **THEN** `rounds` holds one entry for that round, with the outcome `revise`

#### Scenario: A rewrite keeps the history
- **WHEN** `egm-review.json` already holds two entries and a new round reports
- **THEN** `rounds` holds the two entries followed by the new one

### Requirement: A stale resume records nothing
`egm-review.sh decided` SHALL fail before any write when the entry of `rounds` whose `run` is the resumed run is not the last entry, and `flow-review` SHALL end in the terminal state `decided_stopped` with a message that names the change and says to answer the last round or to run `flow-review` again.

#### Scenario: A stale resume
- **WHEN** `rounds` holds the entry of run `r1` followed by the entry of run `r2`, and run `r1` resumes with `egm_decision=proceed`
- **THEN** the run ends in `decided_stopped` with that message, and `flow-review.json` and `egm-review.json` stay unchanged

### Requirement: The round follows the last outcome
On a branch where the review is recorded, `init` SHALL start round 2 when the last entry of `rounds` has the outcome `revise`, and round 1 otherwise; on any other branch, and outside a git work tree, it SHALL start round 1. It SHALL write the round to `.awf/status/egm/round`.

#### Scenario: After a revise
- **WHEN** the last entry of `rounds` has the outcome `revise`
- **THEN** `init` writes `2` to `.awf/status/egm/round`

#### Scenario: After a clean or accepted round
- **WHEN** the last entry of `rounds` has the outcome `clean` or `accepted`
- **THEN** `init` writes `1` to `.awf/status/egm/round`

#### Scenario: Without history
- **WHEN** the change has no `egm-review.json`, or one without `rounds`
- **THEN** `init` writes `1` to `.awf/status/egm/round`

#### Scenario: On the base branch
- **WHEN** `init` runs on `main` and the last entry of `rounds` has the outcome `revise` or `waiting`
- **THEN** `init` writes `1` to `.awf/status/egm/round`

### Requirement: A round without an answer stops the next run
On a branch where the review is recorded, when the last entry of `rounds` has the outcome `waiting`, `init` SHALL stop before it removes any file of `.awf/status/egm/`, and `flow-review` SHALL end in the terminal state `init_stopped`. Its message SHALL give `awf resume <run> --from check --input egm_decision=<answer>` for the run of that entry, and the deletion of `rounds` from `egm-review.json` for a run that can no longer be resumed.

#### Scenario: A new run on a waiting round
- **WHEN** `flow-review` runs on `docs/propose-<change>` and the last entry of `rounds` has the outcome `waiting`
- **THEN** the run ends in `init_stopped`, the output holds the resume line of that round and the deletion of `rounds`, and `.awf/status/egm/` keeps its files

### Requirement: The brief of round 2 carries round 1
In round 2, `egm-review.sh brief` SHALL add the findings of `.findings` in `egm-review.json`, never those of `.awf/status/egm/`, the rule that a finding addressed by the fixes is not raised again unless the fix is wrong, and `git diff <commit of round 1>` against the working tree, limited to the files of the change without `egm-review.json` and `egm-review.md`.

#### Scenario: Round 2 with uncommitted fixes
- **WHEN** `brief` runs in round 2 and `design.md` has an uncommitted edit since the commit of round 1
- **THEN** the brief holds the findings of round 1, the rule, and a diff with that edit and no line of `egm-review.*`

#### Scenario: The answers of the current round stay out
- **WHEN** `brief` runs in round 2 and `.awf/status/egm/zoom-out.json` holds a finding of the current round
- **THEN** the brief does not hold that finding

#### Scenario: Round 1
- **WHEN** `brief` runs in round 1
- **THEN** the brief holds neither findings of an earlier round nor a diff

### Requirement: Round 2 offers proceed and abandon only
In round 2, `egm-review.sh ask` SHALL offer `proceed` and `abandon` with no recommended answer. On `revise` in round 2, `egm-review.sh decided` SHALL record nothing, and `flow-review` SHALL end in the terminal state `decided_stopped` with a message that names the change and the two answers.

#### Scenario: The question of round 2
- **WHEN** round 2 reports a Blocker
- **THEN** the question offers `proceed` and `abandon` and names no recommended answer

#### Scenario: Revise in round 2
- **WHEN** a round 2 run resumes with `egm_decision=revise`
- **THEN** the run ends in `decided_stopped`, its message says to answer `proceed` or `abandon`, and the outcome of the last entry stays `waiting`

### Requirement: A new review removes only its own files
When it starts a round, `egm-review.sh init` SHALL remove from `.awf/status/egm/` the files that the review writes: `<reviewer>.json` and `<reviewer>.err` of each reviewer, `review.md` and `round`. It SHALL keep every other file of that folder.

#### Scenario: The files of a resolution
- **WHEN** `.awf/status/egm/` holds `zoom-out.json`, `style.err`, `review.md`, `goldfish_review_report.md` and `approved-fixes.md`, and `init` starts a round
- **THEN** the folder holds `goldfish_review_report.md`, `approved-fixes.md` and the new `round` only

### Requirement: The review reads only the answers of its reviewers
The report, the counts, the recorded review and the findings SHALL come from the files `<reviewer>.json` of the reviewers. Another JSON file in `.awf/status/egm/` SHALL NOT change them, nor count as a review.

#### Scenario: Another JSON file during a review
- **WHEN** `.awf/status/egm/` holds the seven answers with one Blocker, and `classification.json` with a finding of severity `Blocker`
- **THEN** `flow-review.json` has `blockers` 1

#### Scenario: Another JSON file without a review
- **WHEN** `.awf/status/egm/` holds only `classification.json`, and the change has no recorded review
- **THEN** `egm-review.sh findings <change> all` exits with 2

### Requirement: The resolution keeps its files next to the review
`/flow:resolve` SHALL save the report of `egm-resolve` as `.awf/status/egm/goldfish_review_report.md`, and the list of approved fixes as `.awf/status/egm/approved-fixes.md`, in the folder where the change is drafted.

#### Scenario: The instructions of the command
- **WHEN** `/flow:resolve <change>` runs
- **THEN** its instructions name both files and say that a new review keeps them
