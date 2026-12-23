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

### Requirement: A missing decision stops the drafting before the gates
When the drafting agent of `flow-propose` or `flow-update` ends and `.awf/status/missing-decision.md` holds text, the workflow SHALL stop without running the gates or the fix agent. The report SHALL have the phase `agent`, the status `failed` and `attempts` 0, since `attempts` counts the passes of the gates. The final message of the workflow SHALL hold the text of the file.

#### Scenario: The agent reports a missing decision
- **WHEN** the drafting agent writes `Decision: the export format` and `Question: CSV or JSON?` to `.awf/status/missing-decision.md`
- **THEN** the workflow fails after one agent step, its report has the phase `agent` and `attempts` 0, no gate runs, and its message holds both lines

#### Scenario: No missing decision
- **WHEN** the drafting agent ends without that file, or leaves it empty
- **THEN** the gates run

#### Scenario: The file of an earlier run
- **WHEN** a workflow starts while `.awf/status/missing-decision.md` holds the text of an earlier run
- **THEN** the file is removed before the agent starts

#### Scenario: The agent also changes the waiver registry
- **WHEN** the drafting agent writes the file and changes the waiver registry
- **THEN** the workflow fails with the phase `gate`, as for any change of the registry

### Requirement: A missing decision in a Susan run is in the message of the run
In a Susan run (`NEXUS_AGENT_RUN_ID` set), whose clone is discarded at the end, a missing decision SHALL stop the workflow in the same way, with the same report. The final message SHALL hold the text of the file and ask to start a new run with the answer in the request. The final message of `flow-resolve`, when the `flow-update` it calls stops on a missing decision, SHALL hold the same text.

#### Scenario: A missing decision in a run
- **WHEN** the drafting agent of `flow-propose` writes both lines to `.awf/status/missing-decision.md` with `NEXUS_AGENT_RUN_ID` set
- **THEN** the workflow fails after one agent step with the phase `agent`, its message holds both lines and `new run`, and nothing is committed

#### Scenario: A missing decision through flow-resolve
- **WHEN** the `flow-update` called by `flow-resolve` stops on a missing decision
- **THEN** the message of `flow-resolve` holds both lines of the file

### Requirement: The drafting instructions say how to report a missing decision
The prompt of the drafting agent and the skills `openspec-writer`, `openspec-propose` and `openspec-update-change` SHALL name `.awf/status/missing-decision.md`, its lines `Decision:` and `Question:`, and the cases it serves: an empty request, one that contradicts the existing change or a decision already taken, and a structuring choice that nobody made. They SHALL ask to write it before any artifact, then to stop.

#### Scenario: The instructions of the drafting agent
- **WHEN** `flow-propose` or `flow-update` starts its drafting agent
- **THEN** the prompt and each skill of that agent name the file, its two lines and these cases, and none asks to stop on them without writing the file

### Requirement: The update procedure waits for nobody inside flow-update
The skill `openspec-update-change` SHALL limit to a use outside `flow-update` its instructions to prompt for a change, to wait for a confirmation before writing and to recommend starting fresh. Inside `flow-update`, it SHALL ask to write the edits that the request settles without a confirmation, and to write `.awf/status/missing-decision.md` instead of asking the user, a request that changes the intent of the change included.

#### Scenario: The procedure of an update without a user
- **WHEN** `flow-update` starts its drafting agent with `openspec-update-change`
- **THEN** each instruction of the skill that asks the user or waits for a confirmation is limited to a use outside `flow-update`, and the skill says that the decision file replaces asking the user

### Requirement: A box that the tools do not read fails the boxes gate
`flow.sh gate boxes <change>` SHALL exit with 30 when a line of `tasks.md` holds a box, `- [ ]` or `- [x]`, that is not the opening of a task (`<n>.<n>` at column 0), a slice (`<n>.<n>.<n>` after exactly two spaces) or a criterion (`D<n>` at column 0, in the Definition of Done), and with 0 otherwise. Its output SHALL give the number of each such line and these three forms. A box inside inline code does not count.

#### Scenario: A box in the middle of a line
- **WHEN** line 12 of `tasks.md` reads `- [ ] 3.4 Add the export - [ ] 3.5 Add the import`
- **THEN** the gate exits with 30 and its output holds `12` and the form of a task

#### Scenario: A checked box after a sentence
- **WHEN** a line reads `See the export. - [x] 3.5 Add the import`
- **THEN** the gate exits with 30 and gives the number of that line

#### Scenario: A box without a number
- **WHEN** a line reads `- [ ] Add the import`
- **THEN** the gate exits with 30 and gives the number of that line and the form of a task

#### Scenario: A slice with another indentation
- **WHEN** a line holds the slice `- [ ] 3.4.1 [ts] Add the export` after four spaces, or after none
- **THEN** the gate exits with 30 and gives the number of that line and the form of a slice, with its two spaces

#### Scenario: A criterion outside the Definition of Done
- **WHEN** a line reads `- [ ] D5 The export works. Verified by: Manual` under a heading other than `## Definition of Done`
- **THEN** the gate exits with 30 and gives the number of that line

#### Scenario: Tasks, slices and criteria at their place
- **WHEN** every task and every criterion opens its line at column 0, the criteria in the Definition of Done, and every slice follows exactly two spaces
- **THEN** the gate exits with 0

#### Scenario: A box cited in inline code
- **WHEN** the text of a task cites `- [ ] 1.1` between backticks
- **THEN** the gate exits with 0

#### Scenario: A box after inline code
- **WHEN** a line starts with a word between backticks, followed by a box outside the backticks
- **THEN** the gate exits with 30

### Requirement: The boxes gate runs when a change is drafted or revised
`flow-gate` SHALL run the gate `boxes` for the commands `propose` and `update` only. Its failure is written to `.awf/status/flow-gate.failed` under the name `boxes`, and a valid waiver of `boxes` lets the change pass, like the other gates.

#### Scenario: Drafting with an unread box
- **WHEN** `flow-gate` runs with the command `propose` or `update` on a change with a box that the tools do not read
- **THEN** `.awf/status/flow-gate.failed` holds `boxes`, and the workflow fails without a waiver

#### Scenario: Another command on an unread box
- **WHEN** `flow-gate` runs with the command `sync`, `archive` or `accept` on that change
- **THEN** the gate `boxes` does not run
