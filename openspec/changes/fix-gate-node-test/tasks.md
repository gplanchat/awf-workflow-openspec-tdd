# Tasks

## Definition of Done

- [ ] D1 The REVIEW phase passes at the thresholds of the project. Verified by: Manual
- [ ] D2 The README describes the gate `premerge` and the criteria it excludes. Verified by: `grep -q 'premerge' README.md && grep -q 'before the merge' README.md`
- [ ] D3 The whole suite passes with the variables of the gate in its environment. Verified by: `TDD_BASE=HEAD TDD_CHANGE=leak TDD_SLICE=9.9 TDD_LEVEL=integration TDD_REPORT=/tmp/leak.xml TDD_CPUS=1 TDD_FORCE=1 TDD_DRY_RUN=1 TDD_MEMORY_MAX=1g TDD_REVIEW_WAIT_FILE=/tmp/leak-wait AWF_AGENT_STEP=1 make test`
- [ ] D4 The registry has the plain RED command and no workaround. Verified by: `grep -qxF '  red: node --test --test-reporter=junit --test-reporter-destination={report} {files}' .awf/languages.yaml && ! grep -qE 'compgen|testsuites' .awf/languages.yaml`
- [ ] D5 The pack and the plugin flow are 0.14.1. Verified by: `grep -q '^version: "0.14.1"' manifest.yaml && grep -q '^PACK_VERSION=0.14.1 ' claude-plugin/scripts/setup.sh && grep -q '"version": "0.14.1"' claude-plugin/.claude-plugin/plugin.json`

## 1. Totals of a node --test report (design D1)

- [x] 1.1 Make `junit_counts` in `scripts/tdd-gate.sh` look for the totals in the order of design D1: attributes of the root tag, last comments `tests`, `fail` and `cancelled`, first tag with attributes, code 12; add the helper `node_total` of D1 and rewrite the comment above `junit_counts` with that order
  - [x] 1.1.1 [ts] [functional] In `scripts/tdd-gate.test.mts`, one test per scenario of `specs/red-gate/spec.md`. The written reports go to a file of `work`, which `TDD_RED_CMD` copies to the path in `TDD_REPORT`. The mutant scenario uses `red-mutants` with `TDD_REVIEW_OUTPUT` and a targeted test file, like the existing `red-mutants` tests. The scenario "A run of node --test" writes a `.test.mjs` file with two `describe`, the first passing and the second failing, and its `TDD_RED_CMD` runs `node --test --test-reporter=junit` on that file, with `NODE_TEST_CONTEXT` removed by `env -u` and `--test-reporter-destination` set to the path in `TDD_REPORT`. Then change `junit_counts`

## 2. Isolation of the suites (design D2)

- [x] 2.1 Add `scripts/test-env.mts` as in design D2, and import it first in every suite that starts a child process
  - [x] 2.1.1 [ts] [functional] RED writes only `scripts/test-env.test.mts`: a `node` process started with `TDD_BASE=inherited`, `TDD_SLICE=1.1`, `AWF_AGENT_STEP=1` and `PACK_TEST_KEEP=1` imports `test-env.mts`, starts a child without `env` that prints its environment, then one with a spread of `process.env` and `TDD_BASE` set to `HEAD`: the first has none of the three names and has `PACK_TEST_KEEP`, the second has `TDD_BASE=HEAD`; each other `scripts/*.test.mts` that cites `node:child_process` has the import line of `./test-env.mts` given in design D2, and the failure lists the files without it. GREEN creates `scripts/test-env.mts`, adds the line as the first import of each listed suite, removes the deletion loop and its comment from `scripts/review-slots.test.mts`, and reduces the one of `scripts/tdd-gate.test.mts` to `DATABASE_URL`; it leaves `scripts/test-env.test.mts` as RED wrote it
- [x] 2.2 [docs] In `CONTRIBUTING.md`, section "Run the tests", say that a suite that starts a child process imports `./test-env.mts` first, and why: the gate exports `TDD_*` and `AWF_AGENT_STEP`. Verified by: `grep -q 'test-env.mts' CONTRIBUTING.md`

## 3. Gate premerge (design D3)

- [x] 3.1 Add `check-premerge <change>` to `scripts/openspec-tasks.mts` (header comment, usage message, class `CriterionNeedsSync` extending `DodGateRefused` with the message of D3, pattern of D3 on the command of each criterion), the gate `premerge` to `scripts/flow.sh` (header comment, title of D3, list of the unknown gate message), and the state `premerge` to `workflows/flow-gate.yaml`, version 1.4.0: `levels` goes to `premerge` on success, `premerge` goes to `waivers`, with the `propose|update` filter of `levels`
  - [x] 3.1.1 [ts] [functional] In `scripts/flow.test.mts`: one test per scenario of the requirement "A criterion that runs the sync check fails the premerge gate", through the helper `flow` on the change `existing`, like the tests of `manual`; `premerge` added to `GATES` between `levels` and `waivers`; a test on the `propose|update` filter of the state `premerge`, like the one of `levels`. Then change the two scripts and the workflow

## 4. Drafting instructions and documentation (design D4)

- [x] 4.1 Change `prompts/flow-agent.md`, `skills/openspec-propose/SKILL.md` and `skills/openspec-update-change/SKILL.md` with the texts of design D4
  - [x] 4.1.1 [ts] [functional] In `scripts/flow.test.mts`: the prompt and the two skills each hold `before the merge`, `/flow:sync`, `/flow:archive` and `premerge`; `skills/openspec-propose/SKILL.md` no longer holds `main specs synced`. Then change the three files
- [x] 4.2 [docs] In `README.md`: complete the item "Each criterion of the Definition of Done carries its check command, or `Manual`" with the rule (the final review of `/flow:apply` runs the criteria before the merge, so a criterion needs neither the merge, nor `/flow:sync`, nor `/flow:archive`; the gate `premerge` of `flow-propose` and `flow-update` fails on one that runs `flow.sh gate synced`; `/flow:sync` checks the main specs itself), and add `premerge` to the list of gates of the node `GATES` in the diagram. Verified by: `test $(grep -c 'premerge' README.md) -ge 2 && grep -q 'before the merge' README.md`

## 5. Release and registry

- [x] 5.1 [outillage] Set `version` to `"0.14.1"` in `manifest.yaml`, `PACK_VERSION=0.14.1` in `claude-plugin/scripts/setup.sh` (its comment stays), `"version": "0.14.1"` in `claude-plugin/.claude-plugin/plugin.json`, and the example `@0.14.1` in the installation section of `README.md`. Verified by: `node --test scripts/claude-plugin.test.mts && grep -q '^version: "0.14.1"' manifest.yaml && grep -q '@0.14.1' README.md`
- [x] 5.2 [outillage] Last task, after every slice (design, Migration Plan). In `.awf/languages.yaml`, entry `ts`: remove the prefix that unsets the variables (from `env` to the closing parenthesis of the `compgen` substitution) from `test`, `review`, `red`, `checks` and `merge_checks`; set `red` to `node --test --test-reporter=junit --test-reporter-destination={report} {files}`, without quotes; remove the two comments that explain the workarounds (lines 4 and 5 of the header, and the two lines above `red`). Verified by: `grep -qxF '  red: node --test --test-reporter=junit --test-reporter-destination={report} {files}' .awf/languages.yaml && grep -qxF '    nodetest: make test' .awf/languages.yaml && ! grep -qE 'compgen|testsuites|TDD_' .awf/languages.yaml`
