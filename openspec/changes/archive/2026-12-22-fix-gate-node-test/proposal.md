# Proposal

## Why

Applying `feat-review-convergence` to this repository with the pack itself showed three defects. Two of them are hidden
today by workarounds in the language registry of the repository (`.awf/languages.yaml`, the file that gives the gates
the commands of each language); the third one has no workaround.

1. **The RED gate does not read the report of `node --test`.** The RED phase runs the new tests of a slice and expects
   a failure; `tdd-gate.sh` reads the totals from the attributes of a `<testsuites>` or `<testsuite>` tag. The JUnit
   reporter of Node 24 writes `<testsuites>` without attributes and gives the totals in comments (`<!-- tests 22 -->`,
   `<!-- fail 1 -->`). The gate then ends with code 12, "no test report", although the report exists.
2. **The variables of the gate reach the tests of the pack.** `tdd-gate.sh` and the slice workflows export `TDD_*`
   variables to the test commands. The suites of this repository start `tdd-gate.sh`, `flow.sh` and the workflows in
   child processes that inherit them: 36 tests failed in the review of one slice.
3. **A Definition of Done can hold a criterion that cannot pass.** The final review of `/flow:apply` runs the criteria
   before the merge into `main`, and `/flow:sync` carries the deltas into the main specs after it. A criterion that runs
   `flow.sh gate synced <change>` therefore fails in every final review, and the drafting skill asks for one.

## Goals

- A project whose tests run with `node --test` declares a plain `red` command, without rewriting the report.
- The suites of the pack give the same result inside and outside the gate.
- `flow-propose` and `flow-update` stop a Definition of Done that runs the sync check, with a message that says why and
  what to do.

## Non-goals

- Changing which variables the gate exports: the commands of a project read some of them (`TDD_REPORT`, `TDD_CPUS`).
- Detecting every criterion that needs the merge, the sync or the archive. The gate recognises `flow.sh gate synced`;
  the prompt and the skills cover the others.
- Changing `flow-sync` or `flow-archive`.
- Telling a test file that does not load from a failing test: Node reports both as a failure.

## What Changes

- The RED phase and the RED phase of a mutant read the totals that `node --test` writes in comments when the root tag
  of the report has neither `failures` nor `errors`. A cancelled test counts as a failure. The reports of PHPUnit,
  Vitest and the pack's own converters read as before.
- Each test suite of the pack that starts a child process first removes `TDD_*` and `AWF_AGENT_STEP` from its
  environment.
- `flow-gate` gains the gate `premerge`, run for `flow-propose` and `flow-update` only: it fails when a criterion of the
  Definition of Done runs `flow.sh gate synced`.
- The prompt of the drafting agent, the skills `openspec-propose` and `openspec-update-change`, and the README say that
  a criterion needs neither the merge, nor the sync, nor the archive.
- The registry of this repository drops both workarounds.
- Release: pack and plugin flow 0.14.1.

## Capabilities

### New Capabilities

- `red-gate`: how the RED phases of `tdd-gate.sh` read the totals of a JUnit report and what they conclude from them.
- `pack-tests`: the conditions under which the test suites of the pack run, here their isolation from the variables of
  the gate that starts them.
- `change-drafting`: the rules that `flow-propose` and `flow-update` apply to a drafted change, here the criteria that
  its Definition of Done accepts.

### Modified Capabilities

None: `egm-review` and `egm-brainstorm` do not change.

## Impact

- Scripts: `scripts/tdd-gate.sh` (`junit_counts`), `scripts/openspec-tasks.mts` (command `check-premerge`),
  `scripts/flow.sh` (gate `premerge`), and the new module `scripts/test-env.mts`.
- Tests: `scripts/tdd-gate.test.mts`, `scripts/flow.test.mts`, the new `scripts/test-env.test.mts`, and one import in each
  suite that starts a child process.
- Workflow, prompt and skills: `workflows/flow-gate.yaml` (version 1.4.0), `prompts/flow-agent.md`,
  `skills/openspec-propose/SKILL.md`, `skills/openspec-update-change/SKILL.md`.
- Documentation: `README.md`, `CONTRIBUTING.md`.
- Release and registry: `manifest.yaml`, `claude-plugin/scripts/setup.sh`, `claude-plugin/.claude-plugin/plugin.json`,
  `.awf/languages.yaml`.
- Compatibility: a change already drafted with a sync criterion still goes through `flow-sync`, `flow-archive` and
  `flow-accept`. Its next `flow-update` fails until the criterion goes, or until a person waives the gate.
