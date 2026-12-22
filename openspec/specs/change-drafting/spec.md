# change-drafting Specification

## Purpose

The rules that the drafting workflows `flow-propose` and `flow-update` apply to a change before they commit it, starting
with the criteria that its Definition of Done accepts.

## Requirements

### Requirement: A criterion that runs the sync check fails the premerge gate
`flow.sh gate premerge <change>` SHALL exit with 30 when the command of a criterion of the Definition of Done, checked or not, runs `flow.sh gate synced`, and with 0 otherwise. Its output SHALL name the criteria, say that the final review runs them before the merge while `/flow:sync` runs after it, and ask to remove them from `tasks.md` and from the baseline of `openspec/config.yaml`.

#### Scenario: A sync criterion
- **WHEN** the Definition of Done has a criterion D3 verified by `bash scripts/flow.sh gate synced <change>`
- **THEN** the gate exits with 30, and its output holds `D3`, `/flow:sync`, `before the merge` and `openspec/config.yaml`

#### Scenario: A quoted path
- **WHEN** the command of a criterion is `bash "$PACK/scripts/flow.sh" gate synced <change>`
- **THEN** the gate exits with 30

#### Scenario: Another gate in a criterion
- **WHEN** the command of a criterion runs `flow.sh gate deltas <change>`, and no criterion runs the sync check
- **THEN** the gate exits with 0

#### Scenario: The sync check outside the Definition of Done
- **WHEN** a task of `tasks.md`, outside the Definition of Done, cites `flow.sh gate synced`
- **THEN** the gate exits with 0

#### Scenario: A change without a Definition of Done
- **WHEN** `tasks.md` has no Definition of Done section
- **THEN** the gate exits with 0

### Requirement: The premerge gate runs when a change is drafted or revised
`flow-gate` SHALL run the gate `premerge` for the commands `propose` and `update` only. Its failure is written to `.awf/status/flow-gate.failed` under the name `premerge`, and a valid waiver of `premerge` lets the change pass, like the other gates.

#### Scenario: Drafting
- **WHEN** `flow-gate` runs with the command `propose` or `update` on a change with a sync criterion
- **THEN** `.awf/status/flow-gate.failed` holds `premerge`, and the workflow fails without a waiver

#### Scenario: Sync, archive and acceptance of an older change
- **WHEN** `flow-gate` runs with the command `sync`, `archive` or `accept` on a change with a sync criterion
- **THEN** the gate `premerge` does not run

### Requirement: The drafting instructions exclude criteria that need the merge
The prompt of the drafting agent and the skills `openspec-propose` and `openspec-update-change` SHALL say that the Definition of Done holds no criterion that needs the merge into `main`, `/flow:sync` or `/flow:archive`. The skill `openspec-propose` MUST NOT list the sync of the main specs in the common base of the Definition of Done.

#### Scenario: The instructions of a new change
- **WHEN** `flow-propose` starts its drafting agent
- **THEN** the prompt and the skill `openspec-propose` exclude a criterion that needs the merge, `/flow:sync` or `/flow:archive`, and the skill does not ask for `main specs synced`

#### Scenario: The instructions of a revision
- **WHEN** `flow-update` starts its drafting agent
- **THEN** the prompt and the skill `openspec-update-change` exclude the same criteria
