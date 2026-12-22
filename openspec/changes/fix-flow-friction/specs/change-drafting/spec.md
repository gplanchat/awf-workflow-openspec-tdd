# Spec Delta

## ADDED Requirements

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

### Requirement: The drafting instructions say how to report a missing decision
The prompt of the drafting agent and the skills `openspec-writer`, `openspec-propose` and `openspec-update-change` SHALL name `.awf/status/missing-decision.md`, its lines `Decision:` and `Question:`, and the cases it serves: an empty request, one that contradicts the existing change or a decision already taken, and a structuring choice that nobody made. They SHALL ask to write it before any artifact, then to stop.

#### Scenario: The instructions of the drafting agent
- **WHEN** `flow-propose` or `flow-update` starts its drafting agent
- **THEN** the prompt and each skill of that agent name the file, its two lines and these cases, and none asks to stop on them without writing the file

### Requirement: A box after other text fails the boxes gate
`flow.sh gate boxes <change>` SHALL exit with 30 when a line of `tasks.md` holds `- [ ]` or `- [x]` after other text, and with 0 otherwise. Its output SHALL give the number of each such line and ask to put the box at the start of its own line. A box inside inline code does not count.

#### Scenario: A box in the middle of a line
- **WHEN** line 12 of `tasks.md` reads `- [ ] 3.4 Add the export - [ ] 3.5 Add the import`
- **THEN** the gate exits with 30 and its output holds `12`

#### Scenario: A checked box after a sentence
- **WHEN** a line reads `See the export. - [x] 3.5 Add the import`
- **THEN** the gate exits with 30 and gives the number of that line

#### Scenario: Tasks and slices at their place
- **WHEN** every box opens its line, after spaces only for a slice
- **THEN** the gate exits with 0

#### Scenario: A box cited in inline code
- **WHEN** the text of a task cites `- [ ] 1.1` between backticks
- **THEN** the gate exits with 0

#### Scenario: A box after inline code
- **WHEN** a line starts with a word between backticks, followed by a box outside the backticks
- **THEN** the gate exits with 30

### Requirement: The boxes gate runs when a change is drafted or revised
`flow-gate` SHALL run the gate `boxes` for the commands `propose` and `update` only. Its failure is written to `.awf/status/flow-gate.failed` under the name `boxes`, and a valid waiver of `boxes` lets the change pass, like the other gates.

#### Scenario: Drafting with a misplaced box
- **WHEN** `flow-gate` runs with the command `propose` or `update` on a change with a box after other text
- **THEN** `.awf/status/flow-gate.failed` holds `boxes`, and the workflow fails without a waiver

#### Scenario: Another command on a misplaced box
- **WHEN** `flow-gate` runs with the command `sync`, `archive` or `accept` on that change
- **THEN** the gate `boxes` does not run
