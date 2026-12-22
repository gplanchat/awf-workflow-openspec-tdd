# red-gate Specification

## Purpose

How the RED phases of `tdd-gate.sh` (`red` and `red-mutants`) read the totals of a JUnit report, whichever test runner
wrote it, and the exit code they give from those totals.

## Requirements

### Requirement: The RED phases read the totals that node --test writes in comments
When the first `<testsuites>` or `<testsuite>` tag of the report has neither a `failures` nor an `errors` attribute, and the report holds the comments `<!-- tests N -->` and `<!-- fail N -->`, `tdd-gate.sh red` and `tdd-gate.sh red-mutants` SHALL take the totals from the last comment of each name. The number of errors is then 0.

#### Scenario: A failing test outside any suite
- **WHEN** `tdd-gate.sh red` reads a report with a bare `<testsuites>` tag, `<!-- tests 22 -->` and `<!-- fail 1 -->`
- **THEN** it exits with 0 and prints 1 test failure out of 22

#### Scenario: Only passing tests
- **WHEN** `tdd-gate.sh red` reads a report with a bare `<testsuites>` tag, `<!-- tests 3 -->` and `<!-- fail 0 -->`
- **THEN** it exits with 10

#### Scenario: A passing suite before a failing one
- **WHEN** the report has a bare `<testsuites>` tag, a first nested `<testsuite>` with `failures="0"`, a second one with `failures="1"`, `<!-- tests 2 -->` and `<!-- fail 1 -->`
- **THEN** `tdd-gate.sh red` exits with 0 and prints 1 test failure out of 2

#### Scenario: A diagnostic that looks like a total
- **WHEN** a test writes the diagnostic `fail 9`, which the report holds as `<!-- fail 9 -->` before the final `<!-- fail 0 -->`
- **THEN** `tdd-gate.sh red` exits with 10

#### Scenario: A mutant killed by a passing test
- **WHEN** `tdd-gate.sh red-mutants` reads a report with a bare `<testsuites>` tag, `<!-- tests 2 -->` and `<!-- fail 0 -->`, for a test file that targets a mutated file
- **THEN** it exits with 0

#### Scenario: A run of node --test
- **WHEN** the RED command runs `node --test --test-reporter=junit` on a file with one passing and one failing suite, and writes its report to the path that the gate gives
- **THEN** `tdd-gate.sh red` exits with 0 and prints 1 test failure out of 2

### Requirement: A cancelled test counts as a failure
When the totals come from the comments, `tdd-gate.sh` SHALL add the number of the last `<!-- cancelled N -->` comment to the number of failures. A report without that comment counts no cancelled test.

#### Scenario: A test cancelled by its timeout
- **WHEN** `tdd-gate.sh red` reads a bare `<testsuites>` tag, `<!-- tests 2 -->`, `<!-- fail 0 -->` and `<!-- cancelled 1 -->`
- **THEN** it exits with 0 and prints 1 test failure out of 2

### Requirement: A report with counting attributes reads as before
`tdd-gate.sh` SHALL take the totals from the first tag that has a `failures` or an `errors` attribute when the root tag has one, or when the report lacks the comment `tests` or the comment `fail`. A report with neither such a tag nor these comments SHALL end the phase with code 12.

#### Scenario: Attributes on the root tag
- **WHEN** the report has `<testsuites tests="3" failures="1" errors="0">` and holds `<!-- tests 9 -->` and `<!-- fail 0 -->`
- **THEN** `tdd-gate.sh red` exits with 0 and prints 1 test failure out of 3

#### Scenario: The report of PHPUnit
- **WHEN** the report has a bare `<testsuites>` tag, then `<testsuite tests="3" failures="1" errors="0">`, and no comment
- **THEN** `tdd-gate.sh red` exits with 0 and prints 1 test failure out of 3

#### Scenario: A report without totals
- **WHEN** the report holds `<testsuites></testsuites>` and no comment
- **THEN** `tdd-gate.sh red` exits with 12
