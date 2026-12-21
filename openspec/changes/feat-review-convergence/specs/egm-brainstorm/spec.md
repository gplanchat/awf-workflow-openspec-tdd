# Spec Delta

## Purpose

The EGM review of an idea by `/flow:brainstorm`: how many review rounds it runs, the evidence it asks of its reviewers,
and which findings can change the direction of the concepts brief `.awf/briefs/<change>.md`.

## ADDED Requirements

### Requirement: The idea is written to the concepts brief before the first round
Before the first round, `/flow:brainstorm` SHALL write the idea to `.awf/briefs/<change>.md` under a heading `Hypothesis`, followed by the line `Review rounds: 0`, and the reviewers SHALL read that file. When the file already exists, `/flow:brainstorm` SHALL keep it and read the count from it. A round is one launch of the six reviewers.

#### Scenario: A new idea
- **WHEN** `/flow:brainstorm <change> <idea>` starts and `.awf/briefs/<change>.md` does not exist
- **THEN** the file holds a heading `Hypothesis` with the idea and the line `Review rounds: 0` before any reviewer starts

#### Scenario: A brief already reviewed once
- **WHEN** `.awf/briefs/<change>.md` holds `Review rounds: 1`
- **THEN** the next launch of the reviewers is the second round

### Requirement: The reviewers of an idea give their evidence
The prompt of each reviewer of `/flow:brainstorm` SHALL ask for the `confidence` and `evidence` of each finding, with the levels `verified`, `inferred` and `unsourced` of `flow-review`.

#### Scenario: The prompt of a reviewer
- **WHEN** `/flow:brainstorm` launches a reviewer
- **THEN** its prompt asks for `confidence` and `evidence` with `path`, `lines` and `quote`

### Requirement: Only a found quote changes the direction
Before acting on a finding, `/flow:brainstorm` SHALL look up its quote with `Grep`. A finding whose quote is not found SHALL count as `inferred`. Only a `verified` finding SHALL change the direction of the concepts brief; the others SHALL go to a section `Later`.

#### Scenario: A quote not found
- **WHEN** a reviewer gives a verified finding whose quote `Grep` does not find
- **THEN** the finding goes to the section `Later` and the direction of the brief stays as it is

### Requirement: The brief keeps the hypothesis, the round count and the later findings
When `/flow:brainstorm` writes the concepts brief from the template of the EGM skill, it SHALL keep `Hypothesis`, the line `Review rounds` increased by one, and `Later` above `Overview`, and put out-of-scope items in `Out-of-Scope Non-Goals`. `/flow:propose` SHALL read neither `Later` nor `Out-of-Scope Non-Goals` as a requirement.

#### Scenario: The brief after the first round
- **WHEN** the first round ends and the brief is written
- **THEN** `.awf/briefs/<change>.md` holds `Hypothesis`, `Review rounds: 1` and `Later` above `Overview`

### Requirement: Two rounds at most
After the second round, `/flow:brainstorm` SHALL skip the refinement loop of the EGM skill and SHALL not offer the option `Continue refining`.

#### Scenario: The end of the second round
- **WHEN** the brief reads `Review rounds: 2`
- **THEN** `/flow:brainstorm` offers no further round and points to `/flow:propose <change>`
