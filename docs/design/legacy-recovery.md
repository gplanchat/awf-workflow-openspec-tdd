# Design: recovering the specs of a legacy project

Status: draft for review, 2026-12-01. Target: openspec-tdd 0.12.0 to 0.14.0, Mikado later. Not yet reviewed.

## Context

openspec-tdd applies OpenSpec changes test first. It assumes that `openspec/specs/` describes what the code does. A
legacy project has no such specs, and often no domain model, no layers and few tests: entities are anemic, their state
is written from helpers and managers, and the framework composes the code through configuration files and strings.

This design adds a legacy track to the pack. You recover the main specs of an existing project from its code, review
them as an ordinary change, then refactor the code in small TDD changes, each protected by a golden master (a test that
records what the current code outputs for chosen inputs and fails when that output changes).

The track maps legacy discovery onto OpenSpec:

| Discovery | OpenSpec |
|---|---|
| Bounded context | Capability (`openspec/specs/<capability>/spec.md`) |
| Use case | Requirement |
| Golden master case | Scenario |
| Finding that no tool proves | Open question in `design.md` |

## Goals

- Recover the main specs of a project from its code, as a change that people review and accept.
- Pin the behaviour of a use case with a golden master before any extraction, rename or move.
- Give each finding a location (`file:line`), a confidence and its justification.
- Produce the same findings from one run to the next on the same commit.

## Non-goals

- Deleting dead code. The track classifies candidates; a person decides.
- Writing the main specs directly. Recovered specs go through the change cycle.
- Reading production logs. The track has no access to them.
- Mikado refactoring. It comes in a later change (see [Later: Mikado](#later-mikado)).

## Decisions

### D1. What a tool does and what the agent does, step by step

Each step calls an existing tool when one exists: static analysis, a dead code detector, `git log`, the console of the
framework, the Composer class map, coverage, an Xdebug trace. These tools return the same result for the same commit
and run faster than an agent. An agent step exists only where tooling falls short, works on the files the tools wrote,
and each agent step below names the gap that justifies it. This extends the rule the pack already applies: transitions
depend on the exit codes of tools.

`flow-recover` runs discovery, then `characterize` for each use case you select, then writes the specs. A scenario
comes from a golden master case; a use case without a golden master gets scenarios read from the code, at `medium`
confidence at most (D7), and the `design.md` of the change lists it. Steps of `flow-recover`:

| Step | Tool | Left to the agent, and why |
|---|---|---|
| Frameworks | `recover.sh detect` (lock files, version files) | Nothing |
| Entry points | Console of the framework (`debug:router`, `route:list`, merged Magento configuration), crontab, `RewriteRule` and nginx `location` lines, a search for dispatch patterns (`$_GET['action']`, `switch` on the HTTP method, `include` of a variable, `argv`) | The meaning of a custom dispatch the search lists: no generic tool extracts the discriminant of a hand-written `switch` |
| Write map | References of setters (static analysis), search for string accessors (`setData('key')`, array access, `__set`/`__call`), `UPDATE` statements, the database schema | Grouping state written together into candidate aggregates, and the invariants around it: no tool computes an invariant |
| Contexts | Change coupling from `git log --name-only`, tables shared according to the write map, the dependency graph (deptrac, dependency-cruiser, `callgraph` for Go) | Vocabulary and the final grouping: no tool extracts the meaning of names. A grouping the tooled clues do not support becomes a hot spot (an open point the report names for a person to settle) |
| Composition | Dump of the service container, compiled metadata, merged configuration, the Composer class map, `recover.sh resolve` (string literals joined with symbols); at run time, the trace taken during the golden master | The naming convention of an unknown framework, when the exact join fails |
| Dead code | Detector of the language (shipmonk/dead-code-detector, knip, `deadcode`, rustc warnings), `recover.sh dead-code` (join with coverage, classification) | An opinion on candidates classified as possible dynamic calls |
| Specs | `openspec validate --strict` and the existing gates | Writing requirements and scenarios from the findings: no tool writes this prose |
| Event Storming (optional) | `recover.sh board-check` (rules of the board) | Naming events and commands from the findings |

Steps of `characterize`:

| Step | Tool | Left to the agent, and why |
|---|---|---|
| Inputs | Coverage and branches of the use case | Choosing input partitions: no tool derives meaningful partitions |
| Capture | Snapshot library of the language (spatie/phpunit-snapshot-assertions, vitest `toMatchSnapshot`, goldie, insta) | Writing the test |
| Stability | Two runs, then a diff of the outputs (`recover.sh stable`) | Masks for the fields the diff shows unstable (dates, ids), and only those |
| Guard | The test passes on the current code; coverage of the files of the use case; mutation when the registry declares `mutation` | Nothing |

### D2. The change that carries the recovered specs

`flow-recover` writes a change named `docs-recover-<capability>`, one per bounded context, whose deltas only add
requirements. It then follows the existing cycle: `flow-review` (the EGM review agents), `flow-accept`, `flow-sync`. `check-synced`
keeps its meaning, and a person accepts every recovered requirement.

The change carries a Definition of Done whose criteria are marked `Manual`, and a `[docs]` review task. Checked on
2026-12-01 against main (0.11.0) on a throwaway repository: the `validation`, `deltas`, `dod`, `manual` and `levels`
gates pass on such a change, and the task classifies as manual. The `scope` gate of `propose` was not run.

The findings live under `.awf/status/recover/`, not in `.awf/briefs/<change>.md`, which `/flow:brainstorm` and the
workshops already share.

### D3. Framework detection and the framework table

`recover.sh detect` writes `.awf/status/recover/frameworks.json`: one entry per directory (`dir`), each with an
ordered stack from the base to the product, and for each level its version, its version group and its proof
(`file:line`). A directory can hold Symfony, then OroPlatform, then OroCommerce. Sources: `composer.lock`,
`package-lock.json` (or `pnpm-lock.yaml`, `yarn.lock`), `app/Mage.php` for Magento 1, `wp-includes/version.php` for
WordPress.

The pack ships `references/frameworks/frameworks.yaml`. One entry per framework and version group gives the version
bounds, `extends: <framework>` for the level below, the command of each tool (`entry_points`, `container_dump`,
`classmap`, `events`, one line per configuration file type for Oro and Akeneo), the whitelist of D6 and the sheets to
read. `recover.sh` runs the tools of each level from the base up; an upper level overrides a command of the same tool
below it. A project overrides a command in `.awf/recover.yaml` under `tools.<framework>.<tool>`, for a console in a
container or a non-standard path. This file is separate from `.awf/languages.yaml`, whose parser reads every
top-level key as a language. A version outside every group, or an unknown framework, takes the
generic entry (plain PHP or plain Node), and the report names it.

The workflows branch on nothing: awf conditions read the text output of a step, not a JSON file, and a list of stacks
would multiply branches. A new version group is one entry and one sheet.

Version bounds come from the official documentation of each framework, each one citing the change that justifies it
(a command or option added or removed, a change in injection or events). None is set from memory.

Frameworks: Magento 1, Magento 2, Symfony 5 and later, the Oro family (OroPlatform, OroCRM, OroCommerce, Marello),
plain PHP, then Laravel 6 and later, WordPress, Express, NestJS and Akeneo PIM CE.

### D4. Selecting and delivering the framework sheets

Each framework has `references/frameworks/<framework>/common.md` and one sheet per version group, with five sections:
entry points; services and injection; how a string identifier resolves to a class
(`Mage::getModel('catalog/product')` to `Mage_Catalog_Model_Product`); magic accessors; events and observers.

Checked on 2026-12-01 with awf 0.12.0: an agent step receives the text of `SKILL.md` and the absolute path of the
skill directory, not the files of `references/`; the agent reads them with `Read`. A pack installed under the home
directory sits outside the project, where a sandbox hook can deny that read. `recover.sh sheets` therefore
concatenates the sheets of the detected stacks into `.awf/status/recover/sheets.md`, inside the project, and the
prompt names that file. The agent reads only the sheets of the detected versions.

### D5. Joins are tested TypeScript subcommands

Every join of tool outputs is a subcommand of `scripts/recover.mts`, behind a `scripts/recover.sh` wrapper without
logic, tested like `openspec-tasks.mts`, to be ported to Go with the other scripts. No new logic in bash.

| Subcommand | Input | Output |
|---|---|---|
| `detect` | Lock and version files | `frameworks.json` |
| `sheets` | `frameworks.json` | `sheets.md` |
| `resolve` | String literals of code and configuration, the class map, the conventions of `frameworks.yaml`, an optional trace | Links string to symbol, each `static`, `runtime` or both |
| `coupling` | `git log --name-only` | Pairs of files changed together, with counts |
| `dead-code` | Detector output, coverage of the golden master, `resolve` output | Candidates classified: unreachable statically, never run by characterization, possible dynamic call |
| `data` | `data` of `.awf/recover.yaml` (D6) | Structure and metadata of the whitelisted tables |
| `stable` | Two outputs of a golden master | The fields that differ |
| `board-check` | An Event Storming YAML | Exit 30 and the broken rules, or 0 |

Mikado adds `overlap` later (D9).

### D6. Data stored in the database

Part of the composition lives in the database: extended entity configuration in Oro, families and attributes in
Akeneo, EAV attributes in Magento. A project declares an optional source in `.awf/recover.yaml`:

```yaml
data:
  kind: dump        # dump, database or fixtures
  path: var/dump.sql
  # for a database: dsn_env: RECOVER_DSN (the name of an environment variable that holds the DSN)
```

- Only the tables of the whitelist in `frameworks.yaml` are read. No customer row enters a finding.
- A dump is read as text: `recover.sh data` extracts the statements of whitelisted tables without loading the dump into
  a server. Nothing from the dump is copied under `.awf/status/` or into a commit, apart from structure findings.
- A staging database receives only `SELECT` on whitelisted tables. The pack cannot enforce read-only access: the
  documentation requires a read-only account, and the report repeats it.
- Tables that hold secrets, such as `core_config_data` in Magento, stay outside the whitelist; when a section is needed,
  only configuration paths are read, without their values.
- Without a `data` source, each element stored in the database becomes a named hot spot.

### D7. Findings

Each step writes `.awf/status/recover/<step>.jsonl`, one finding per line: `id`, `kind`, `file`, `line`, `source`
(the tool, or `agent`), `confidence`, `justification`. Confidence is `high` when a tool proves the finding statically
and the golden master trace confirms it, `medium` when one tooled source supports it, `low` when only an agent
inference supports it. A string accessor found by text search says so in its justification. A `low` finding never
becomes a requirement: it becomes an open question in the `design.md` of the change.

### D8. Optional Event Storming board

`flow-recover` can write an Event Storming board in a YAML format, version 1: `version`, `project`, `revision`,
`lanes[id, name]`, `cards[id, kind, text, column, lane]`, kinds `domain-event`, `command`, `actor`, `policy`,
`read-model`, `external-system`, `aggregate`, `hot-spot`. `recover.sh board-check` enforces the rules of the board:
patterns of `project` and ids, text 1 to 100 characters after trim, lane name 1 to 60, column 0 to 499, lane empty or
known, at most 200 cards and 20 lanes, and the order of lanes and cards. No board tool imports this file yet; it serves as
context for the agents.

### D9. Later: Mikado

A separate change after this one. The Mikado graph becomes the order of the tasks of `tasks.md`, leaves first, which
the pack already runs. Exploration runs in a throwaway worktree; a command step undoes each attempt
(`git reset --hard`, `git clean -fd`); `max_iterations` and `timeout` bound depth and duration; the explorer has
neither `git commit` nor `git push` in its allowed tools, and the pre-push hook of the pack is a second barrier. The
first node of a poorly covered area calls `characterize`. `recover.sh overlap` serializes leaves that touch the same
files. `mikado-or-debug`, called from `apply-task`, comes last.

### D10. Skills

- `legacy-discovery`: the method of D1 to D7, how to read each tool output, the confidence rules, the sheets.
- `legacy-refactoring`: golden master and characterization before any extraction, rename or move; seams (Feathers);
  the catalogue extract, rename, simplify, move, abstract; strangler fig with an anti-corruption layer per context;
  branch by abstraction; hot spots (change frequency times complexity); subdomain classification and the context map.

Both are written for this pack, without text from skill collections whose licence is unknown. The Oro sheets reuse
my own notes on OroCommerce 5.0 to 7.0, with each version bound checked in the official documentation.

## Releases

| Version | Content |
|---|---|
| 0.12.0 | Both skills; `common.md` sheets, plain PHP and the generic path, Magento 1, Magento 2, Symfony 5+, the Oro family; `frameworks.yaml` |
| 0.13.0 | `characterize` and `/flow:characterize`; `recover.mts` with `detect` and `stable` |
| 0.14.0 | `flow-recover` and `/flow:recover`; `recover.mts` with `sheets`, `resolve`, `coupling`, `dead-code`, `data`, `board-check` |
| Later | Laravel, WordPress, Express, NestJS, Akeneo sheets, in small releases; Mikado |

Each release bumps `manifest.yaml`, `PACK_VERSION` in `claude-plugin/scripts/setup.sh` and `plugin.json` together.

## Risks and open questions

1. Tower (awf) in a pod is not documented, and graft 0.1.3 offers neither a call graph nor dead code detection.
   Nothing depends on them; if one runs in the pod, it becomes one more tool command in `frameworks.yaml`.
2. An Xdebug trace slows the golden master. The trace is optional; without it, `resolve` links stay `static`.
3. shipmonk/dead-code-detector is a PHPStan extension: the project needs PHPStan. Without a detector, the dead code step
   reports that it did not run.
4. The whitelist of tables per framework version must be checked against the schema of each version; a missing table
   becomes a hot spot.
5. A project too large for one run: `flow-recover` takes an optional directory input to recover one area at a time.
6. Golden masters of HTTP use cases need the application running. The project declares how to start it (command
   contract); in a pod, the services available are those of the run.
