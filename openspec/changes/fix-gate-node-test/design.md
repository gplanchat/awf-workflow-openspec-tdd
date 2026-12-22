# Design

## Context

See `proposal.md`, Why, for the three defects. The current state that shapes the approach:

- `junit_counts` (`scripts/tdd-gate.sh:560`) takes the first `<testsuites>` or `<testsuite>` tag that has a `failures` or
  an `errors` attribute. It serves the phases `red` and `red-mutants`, and nothing else reads the totals of a report.
- PHPUnit writes a bare `<testsuites>`, then a `<testsuite>` whose attributes hold the totals. Vitest and the converters
  of the pack write the totals on `<testsuites>`. Node writes a bare `<testsuites>`, one `<testsuite>` with its own
  counts per `describe`, and the totals of the run in comments at the end of the report.
- 14 of the suites `scripts/*.test.mts` start child processes, with `{ ...process.env, ... }`, with a copy of
  `process.env` made when the module loads (`ATTENDED` in `flow.test.mts`, `ENV` in `commands.test.mts`), or with no
  `env` at all, which inherits everything. `tdd-gate.test.mts:15` and `review-slots.test.mts:12` already delete a part
  of the `TDD_*` variables from `process.env`. `node --test` runs each file in its own process.
- `dod-verify` runs the criteria of the Definition of Done at the end of `/flow:apply`, on the branch of the change. The
  merge comes next, then `/flow:sync`, then `/flow:archive`, which replays the criteria.
- `flow-gate` runs its gate `synced` for the command `sync` only. `flow-archive` does not run it: it runs `openspec
  archive --yes`, which updates the main specs from the deltas, then validates the specs strictly.
- `/flow:apply` runs the scripts of the pack **installed** in `.awf/workflow-packs/` or in the data folder of awf, not
  those of the worktree.

## Goals / Non-Goals

**Goals:**

- One change in `junit_counts` covers both RED phases.
- One place removes the variables of the gate, whichever way a suite builds the environment of a child process.
- The new gate leaves the changes already drafted free to be synced, archived and accepted.

**Non-Goals:**

- No change to the variables that `tdd-gate.sh` and the workflows export.
- No `synced` gate in `flow-archive`: the archive carries the deltas itself. Removing the sync criterion removes the
  replay that failed when `/flow:sync` had been forgotten; the main specs still get the deltas from `openspec archive`.
- No change to the message of code 12, nor to its use for a report without totals.

## Decisions

### D1. Order in which `junit_counts` looks for the totals

1. The **root tag** is the first `<testsuites>` or `<testsuite>` tag of the file. When it has a `failures` or an `errors`
   attribute, its attributes give the totals, as today.
2. Otherwise, when the report holds a comment `<!-- tests N -->` and a comment `<!-- fail N -->`, the comments give the
   totals: `tests` as is, failures = `fail` + `cancelled` (0 when that comment is absent), errors = 0.
3. Otherwise, the first tag with one of the two attributes gives the totals, as today (PHPUnit).
4. Otherwise the function returns 1, and the phase ends with code 12.

Step 2 comes before step 3 because a nested `<testsuite>` of Node counts only its own `describe`: with a passing suite
first, step 3 would read 0 failures and end RED with code 10.

The **last** comment of each name counts: `t.diagnostic('fail 9')` writes a comment of the same shape, before the totals.

```bash
# Last total of this name that node --test writes as a comment; a test diagnostic of the same shape comes before it.
node_total() { grep -oE "<!-- $1 [0-9]+ -->" "$2" 2>/dev/null | tail -1 | grep -oE '[0-9]+'; }

junit_counts() {
  local root head tests failures errors cancelled
  root=$(grep -m1 -oE '<testsuites?( [^>]*)?/?>' "$1" 2>/dev/null | head -1)
  if ! grep -qE ' (failures|errors)="[0-9]+"' <<<"$root"; then
    tests=$(node_total tests "$1"); failures=$(node_total fail "$1")
    if [[ -n $tests && -n $failures ]]; then
      cancelled=$(node_total cancelled "$1")
      echo "$tests $((failures + ${cancelled:-0})) 0"
      return
    fi
  fi
  # then the current body, unchanged
}
```

### D2. The suites clean their own environment

`scripts/test-env.mts` is a module without export. It deletes from `process.env` every name that starts with `TDD_`, and
`AWF_AGENT_STEP`:

```ts
// The gate that runs these suites exports its own settings: they stay out of the tests and of their child processes.
for (const name of Object.keys(process.env)) if (/^(TDD_|AWF_AGENT_STEP$)/.test(name)) delete process.env[name];
```

Each `scripts/*.test.mts` that imports `node:child_process` has `import './test-env.mts';` as its first import. Imports
run before the body of a module, so the spreads of `process.env`, the copies made at load and the calls without `env`
all start from the cleaned environment. A variable that a test sets itself comes after and stays.

The import replaces the deletion loop of `review-slots.test.mts:12` with its comment, and the three `TDD_*` names of
`tdd-gate.test.mts:15`, which becomes `delete process.env.DATABASE_URL;` with a comment on that variable only.

`scripts/test-env.test.mts` holds the tests. It starts `node` with the polluted variables set explicitly, so it needs no
import itself, and it checks that every other suite citing `node:child_process` has the import line.

### D3. The gate `premerge`

`openspec-tasks.sh check-premerge <change>` reads the criteria with `criteria()` and collects those whose command
matches `/\bflow\.sh["']?\s+gate\s+["']?synced\b/`, checked or not. When it finds some, it throws
`CriterionNeedsSync`, a subclass of `DodGateRefused`, whose handler already prints the ids and exits with 30. Its
message:

> A Definition of Done criterion runs the sync check, which cannot pass: the final review of /flow:apply runs the
> criteria before the merge into main, and /flow:sync carries the deltas into the main specs after it. Remove the
> criterion from tasks.md, and from the Definition of Done baseline of openspec/config.yaml when it comes from there:
> /flow:sync checks the main specs itself.

Without any, it prints "No Definition of Done criterion runs the sync check." and exits with 0.

`flow.sh` gains `premerge` in the function `gate`, with the title "The Definition of Done of <change> has a criterion
that cannot pass before the merge:", in its header comment and in the list of the message "Unknown gate". The name has
only lowercase letters, which `flow.sh report` requires of a waived gate.

`flow-gate.yaml` moves to version 1.4.0 and gains the state `premerge` between `levels` and `waivers`, with the
`propose|update` filter of `manual` and `levels`.

### D4. The drafting instructions

- `prompts/flow-agent.md` gains a paragraph after the one on the write scope: "The final review of `/flow:apply` runs the
  criteria of the Definition of Done before the merge into `main`: write no criterion that needs the merge, `/flow:sync`
  or `/flow:archive`. The `premerge` gate of `flow-propose` and `flow-update` fails on one that runs `flow.sh gate
  synced`."
- `skills/openspec-propose/SKILL.md`, item "Definition of Done": the common base reads "(REVIEW at the thresholds, README
  up to date)", and the item ends with the same two sentences, followed by "Leave such a criterion out even when the
  project `rules` list it."
- `skills/openspec-update-change/SKILL.md`, item "Definition of Done": the same sentences, and "remove such a criterion
  when the change already has one".

## Alternatives considered

| Alternative | Why it is rejected |
|---|---|
| Read the comments only when no tag has the attributes | With two `describe`, the first nested `<testsuite>` gives the totals, and a failure in the second one is missed. |
| Count the `<testcase>` tags that hold a `<failure>` | It needs an XML parser in bash, and changes the totals of every other runner. |
| Ship a converter for `node --test`, like `go-test-junit.sh` | The report already holds the totals; every project would have to add the converter to its `red` command. |
| A helper `childEnv()` called by each suite | About 60 call sites to change, and a call without `env` or a new spread leaks again. Cleaning `process.env` once covers them all. |
| Stop exporting the variables in `tdd-gate.sh` | The commands of the projects and `review-slots.sh` read them. |
| Extend the gate `dod` in place of a new gate | `dod` also runs for `sync`, `archive` and `accept`: a change already drafted with the criterion could no longer be archived. |
| Skip the criterion in `dod-verify` | A criterion that nobody checks stays in the Definition of Done, and `/flow:archive` stops on its open box. |
| Move `/flow:sync` before the merge | It changes the order of the whole flow; two changes on the same capability would then sync against an old `main`. |

## Risks / Trade-offs

- [`/flow:apply` uses the installed pack 0.14.0: once the registry has the plain `red` command, RED ends with code 12]
  → The registry changes in the last task, after every slice. The next change needs the pack 0.14.1 installed (Migration
  Plan); the session-start check of the plugin reports an older pack.
- [A criterion needs the merge in another way: `openspec-tasks.sh check-synced`, a `test -f openspec/specs/...`] → The
  gate does not see it; the prompt and the skills exclude it. The criterion then fails in the final review, as today.
- [The baseline of a project's `openspec/config.yaml` asks for a sync criterion] → The gate message names that file. A
  person can waive `premerge` for a change, 30 days at most, while the project fixes it.
- [A test file that does not load counts as a failing test in Node's report, so RED accepts it] → The workaround of the
  registry behaves the same way today, and the RED profile asks the agent to read the cause of the failure.
- [A later version of Node changes its comments] → The gate ends with code 12, which stops the slice. One test runs the
  real `node --test` and fails first.
- [A new suite forgets the import] → `test-env.test.mts` fails and names the file; `CONTRIBUTING.md` gives the rule.
- [Security and scale] → No new input: the gate reads the same report and `tasks.md`, and the numbers taken from the
  comments match `[0-9]+` before any arithmetic.

## Migration Plan

1. The slices land first, with the current registry and its workarounds.
2. The release task sets the three versions to 0.14.1.
3. The last task removes the workarounds from `.awf/languages.yaml`.
4. After the merge and the release, install the pack 0.14.1 in this repository before the next `/flow:apply`:
   `awf workflow install gplanchat/awf-workflow-openspec-tdd@0.14.1 --force`.

Projects need no migration. A project that rewrites the report of `node --test` in its `red` command can keep doing so:
attributes on the root tag still come first. Rollback is the previous release, with the workarounds back in the registry.

## Test strategy

The tests are `node:test` suites that run the scripts in temporary folders. All are **functional**: they prove a use
case of a script from its command line, without awf nor agent, and the registry of this repository classifies every
`scripts/*.test.mts` at that level.

| Scenario | Level | Why |
|---|---|---|
| A failing test outside any suite; Only passing tests; A passing suite before a failing one; A diagnostic that looks like a total; A test cancelled by its timeout | functional | `tdd-gate.sh red` on a written report, exit code and output. |
| A mutant killed by a passing test | functional | `tdd-gate.sh red-mutants` on the same kind of report. |
| A run of node --test | functional | `tdd-gate.sh red` with the real runner, already required by the suite: no external service. |
| Attributes on the root tag; The report of PHPUnit; A report without totals | functional | Same, to keep the current reading. |
| Variables inherited from the gate; Another variable; A variable set by the test | functional | A `node` process that imports `test-env.mts`, then prints the environment of its own child. |
| A new suite without the isolation | functional | The text of every suite. |
| A sync criterion; A quoted path; Another gate in a criterion; The sync check outside the Definition of Done; A change without a Definition of Done | functional | `flow.sh gate premerge` in a temporary repository. |
| Drafting; Sync, archive and acceptance of an older change | functional | The state `premerge` of `flow-gate.yaml`, read as text like the tests of `manual` and `levels`. |
| The instructions of a new change; The instructions of a revision | functional | The text of the prompt and of the two skills. |
