# pack-tests Specification

## Purpose

The conditions under which the test suites of the pack (`scripts/*.test.mts`) run, so that a suite gives the same result
from a terminal, from the CI and from the gate that applies a change to the pack itself.

## Requirements

### Requirement: The suites ignore the variables of the gate that runs them
Each suite `scripts/*.test.mts` that starts a child process SHALL leave out of the environment of its child processes every variable whose name starts with `TDD_`, and `AWF_AGENT_STEP`, unless the test sets it itself. Every other variable of the environment SHALL reach the child processes.

#### Scenario: Variables inherited from the gate
- **WHEN** a suite runs with `TDD_BASE`, `TDD_SLICE` and `AWF_AGENT_STEP` in its environment, and starts a child process without setting them
- **THEN** the child process has none of the three

#### Scenario: Another variable
- **WHEN** a suite runs with `PACK_TEST_KEEP=1` in its environment
- **THEN** its child processes have `PACK_TEST_KEEP=1`

#### Scenario: A variable set by the test
- **WHEN** a suite runs with `TDD_BASE=inherited`, and a test starts a child process with `TDD_BASE=HEAD`
- **THEN** the child process has `TDD_BASE=HEAD`

#### Scenario: A new suite without the isolation
- **WHEN** a file `scripts/*.test.mts` starts child processes without the isolation of the other suites
- **THEN** the test suite of the pack fails and names the file
