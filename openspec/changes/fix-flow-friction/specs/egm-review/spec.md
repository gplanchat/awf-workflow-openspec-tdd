# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: A round without an answer stops the next run
On a branch where the review is recorded, when the last entry of `rounds` has the outcome `waiting`, `init` SHALL stop before it removes any file of `.awf/status/egm/`, and `flow-review` SHALL end in the terminal state `init_stopped`. Its message SHALL give `awf resume <run> --from check --input egm_decision=<answer>` for the run of that entry, and the deletion of `rounds` from `egm-review.json` for a run that can no longer be resumed.

#### Scenario: A new run on a waiting round
- **WHEN** `flow-review` runs on `docs/propose-<change>` and the last entry of `rounds` has the outcome `waiting`
- **THEN** the run ends in `init_stopped`, the output holds the resume line of that round and the deletion of `rounds`, and `.awf/status/egm/` keeps its files
