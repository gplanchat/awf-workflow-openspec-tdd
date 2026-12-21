# Spec Delta

## Purpose

The EGM review of a drafted OpenSpec change by `flow-review`: the evidence each finding carries, the checks that keep a
finding without evidence from blocking, the report, and the recorded rounds that end the review after one more round
following a `revise`.

## ADDED Requirements

### Requirement: A finding carries its confidence and evidence
The JSON object of a reviewer SHALL accept, per finding, `confidence` (`verified`, `inferred` or `unsourced`), `evidence` and `failure`. A `verified` finding gives `evidence.path` relative to the repository root, `evidence.lines` and an exact `evidence.quote`; an `inferred` one gives `evidence.path`; an `unsourced` one gives the string `"No direct evidence found"`. The reviewer brief and the prompt describe these fields.

#### Scenario: The prompt describes the evidence
- **WHEN** `egm-review.sh brief <change> <reviewer>` runs and the reviewer agent receives `prompts/egm-review.md`
- **THEN** the text names `confidence` with its three levels, `evidence` with `path`, `lines` and `quote`, the minimum of 20 characters of a quote, and `failure` as required for a Blocker

### Requirement: An unsourced finding becomes a lead
`egm-review.sh save` SHALL store a finding whose `confidence` is `unsourced` or missing with the severity `Lead` and the field `"lead": {"from": <severity given by the reviewer>}`, whatever that severity.

#### Scenario: An unsourced Blocker
- **WHEN** a reviewer returns a Blocker with `confidence` `unsourced`
- **THEN** `.awf/status/egm/<reviewer>.json` holds that finding with the severity `Lead` and `"lead": {"from": "Blocker"}`

#### Scenario: A finding without confidence
- **WHEN** a reviewer returns a Major without `confidence`
- **THEN** the stored finding has the severity `Lead` and `"lead": {"from": "Major"}`

### Requirement: A Blocker without verified evidence becomes a Major
`egm-review.sh save` SHALL store a Blocker whose `confidence` is `inferred`, or that has no `failure`, as a Major with `"downgraded": {"from": "Blocker", "reason": "no verified evidence"}`.

#### Scenario: An inferred Blocker
- **WHEN** a reviewer returns a Blocker with `confidence` `inferred`
- **THEN** the stored finding has the severity `Major` and `"downgraded": {"from": "Blocker", "reason": "no verified evidence"}`

#### Scenario: A verified Blocker without failure
- **WHEN** a reviewer returns a verified Blocker whose quote is in the file, without `failure`
- **THEN** the stored finding has the severity `Major` with the reason `no verified evidence`

### Requirement: The quote of a verified finding is looked up in its file
For a `verified` finding, `egm-review.sh save` SHALL search `evidence.quote` in the whole file `evidence.path`, each run of white space collapsed to one space in both. A quote shorter than 20 characters gives the reason `quote too short`; a missing file or a quote not found gives `quote not found`. A Blocker then becomes a Major with `downgraded`; another finding becomes `inferred`.

#### Scenario: The quote is found at other lines
- **WHEN** a verified Blocker with `failure` quotes a passage that is in the file at other lines than `evidence.lines`
- **THEN** the stored finding stays a Blocker without `downgraded`

#### Scenario: White space differs
- **WHEN** a verified Blocker quotes a passage whose line breaks and repeated spaces differ from the file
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

### Requirement: The evidence path stays inside the repository
`egm-review.sh save` SHALL treat an `evidence.path` that is absolute or holds a `..` segment as a file that does not exist, and SHALL read no file for it.

#### Scenario: A path that leaves the repository
- **WHEN** a verified Blocker gives `evidence.path` `../outside.md`, and that file exists next to the repository with the quoted passage
- **THEN** the stored finding is a Major with the reason `quote not found`

### Requirement: The report lists leads and downgrades apart
`egm-review.sh report` SHALL count only `Blocker`, `Major` and `Nit` in their totals, list the leads in a section `Leads` after `Nit` with the label `note (lead)`, and show the reason of each downgraded finding.

#### Scenario: A report with a lead and a downgrade
- **WHEN** the stored findings hold one lead and one Major downgraded with the reason `quote not found`
- **THEN** `.awf/status/egm/review.md` has a section `Leads` after `Nit` holding the lead as `note (lead)`, and the Major shows `quote not found`

#### Scenario: Leads stay out of the counts
- **WHEN** the stored findings hold one Blocker and two leads marked Blocker by their reviewer
- **THEN** `flow-review.json` has `blockers` 1 and `leads` 2

### Requirement: The status file gives the round, leads and downgrades
`egm-review.sh report` SHALL write `round`, `leads` and `downgraded` in `.awf/status/flow-review.json`. `blockers` SHALL count the Blockers left after the checks, and the run SHALL stop in `waiting` only when that count is above zero. The values of `status` do not change.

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
`egm-review.json` SHALL hold `rounds`, kept across writes. `report` SHALL append `{round, commit, run, outcome}` with the outcome `clean` or `waiting`; `decided` SHALL set the outcome of the last entry to `accepted`, `revise` or `abandoned`; `init` with `egm_reset=true` SHALL append `{reset: true, run, date}`.

#### Scenario: A round answered revise
- **WHEN** a round reports a Blocker, then the run resumes with `egm_decision=revise`
- **THEN** `rounds` holds one entry for that round, with the outcome `revise`

#### Scenario: A rewrite keeps the history
- **WHEN** `egm-review.json` already holds two entries and a new round reports
- **THEN** `rounds` holds the two entries followed by the new one

### Requirement: The round follows the last outcome
`init` SHALL start round 2 when the last entry of `rounds` after the last reset has the outcome `revise`, and round 1 otherwise. It SHALL write the round to `.awf/status/egm/round` and to `flow-review.json`.

#### Scenario: After a revise
- **WHEN** the last entry of `rounds` has the outcome `revise`
- **THEN** `init` writes `2` to `.awf/status/egm/round`

#### Scenario: After a clean or accepted round
- **WHEN** the last entry of `rounds` has the outcome `clean` or `accepted`
- **THEN** `init` writes `1` to `.awf/status/egm/round`

#### Scenario: Without history
- **WHEN** the change has no `egm-review.json`, or one without `rounds`
- **THEN** `init` writes `1` to `.awf/status/egm/round`

### Requirement: A round without an answer stops the next run
When the last entry of `rounds` after the last reset has the outcome `waiting`, `init` SHALL exit with status 4 before it clears `.awf/status/egm/`, with a message that gives `awf resume <run> --from check --input egm_decision=<answer>` for the run of that entry. `flow-review` SHALL end with that message and the status 4.

#### Scenario: A new run on a waiting round
- **WHEN** `flow-review` runs on a change whose last round has the outcome `waiting`
- **THEN** the run fails with the status 4 and the resume line of that round, and `.awf/status/egm/` keeps its files

### Requirement: A reset starts the review again from round 1
`flow-review` SHALL take an input `egm_reset`, `false` by default. With `egm_reset=true`, `init` SHALL append a reset entry to `rounds` and start round 1, whatever the last outcome.

#### Scenario: A reset after a revise in round 2
- **WHEN** `flow-review` runs with `egm_reset=true` on a change whose last entry has the outcome `revise`
- **THEN** `rounds` ends with a reset entry and `init` writes `1` to `.awf/status/egm/round`

### Requirement: The brief of round 2 carries round 1
In round 2, `egm-review.sh brief` SHALL add the findings of round 1 read from `egm-review.json`, the rule that a finding addressed by the fixes is not raised again unless the fix is wrong, and `git diff <commit of round 1>` against the working tree, limited to the files of the change without `egm-review.json` and `egm-review.md`.

#### Scenario: Round 2 with uncommitted fixes
- **WHEN** `brief` runs in round 2 and `design.md` has an uncommitted edit since the commit of round 1
- **THEN** the brief holds the findings of round 1, the rule, and a diff with that edit and no line of `egm-review.*`

#### Scenario: Round 1
- **WHEN** `brief` runs in round 1
- **THEN** the brief holds neither findings of an earlier round nor a diff

### Requirement: Round 2 offers proceed and abandon only
In round 2, `egm-review.sh ask` SHALL offer `proceed` and `abandon` with no recommended answer. `egm-review.sh decided` SHALL exit with status 2 on `revise` in round 2, with a message that names the change and the two answers, and record nothing; `flow-review` SHALL end with that message and the status 2.

#### Scenario: The question of round 2
- **WHEN** round 2 reports a Blocker
- **THEN** the question offers `proceed` and `abandon` and names no recommended answer

#### Scenario: Revise in round 2
- **WHEN** a round 2 run resumes with `egm_decision=revise`
- **THEN** `decided` exits with status 2, its message says to answer `proceed` or `abandon`, and the outcome of the last entry stays `waiting`
