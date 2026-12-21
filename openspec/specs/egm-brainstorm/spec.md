# egm-brainstorm Specification

## Purpose

The EGM review of an idea by `/flow:brainstorm`: the round count kept in the concepts brief `.awf/briefs/<change>.md`,
the file that `/flow:propose` drafts the change from, and the limit of two review rounds.

## Requirements

### Requirement: The concepts brief counts the review rounds
The concepts brief SHALL hold the line `Review rounds: N` right below its title, where a round is one launch of the six reviewers in Step 2 of `skills/egm-brainstorm/SKILL.md` of the EGM plugin. Each time Step 2 writes the brief, `/flow:brainstorm` SHALL write the count plus one. A missing brief, or a brief without that line, SHALL count as 0.

#### Scenario: The brief after the first round
- **WHEN** `/flow:brainstorm <change> <idea>` starts without `.awf/briefs/<change>.md` and its first round writes the brief
- **THEN** the brief holds `Review rounds: 1` right below its title

#### Scenario: A brief already reviewed once
- **WHEN** `.awf/briefs/<change>.md` holds `Review rounds: 1` and `/flow:brainstorm` launches the reviewers
- **THEN** that launch is the second round, and the brief it writes holds `Review rounds: 2`

### Requirement: Two rounds at most
After the second round, `/flow:brainstorm` SHALL skip Step 3 of the EGM skill, the refinement loop, SHALL leave out the option `Continue refining` of the final question of Step 4, and SHALL point to `/flow:propose <change>`.

#### Scenario: The end of the second round
- **WHEN** the second round writes the brief with `Review rounds: 2`
- **THEN** the final question holds no option `Continue refining`, and `/flow:brainstorm` points to `/flow:propose <change>`

### Requirement: A brief reviewed twice launches no reviewer
When `/flow:brainstorm` starts and the concepts brief already reads `Review rounds: 2`, it SHALL launch no reviewer and SHALL point to `/flow:propose <change>`.

#### Scenario: A brief reviewed twice
- **WHEN** `/flow:brainstorm <change> <idea>` starts and `.awf/briefs/<change>.md` holds `Review rounds: 2`
- **THEN** no reviewer starts, the brief stays as it is, and `/flow:brainstorm` points to `/flow:propose <change>`
