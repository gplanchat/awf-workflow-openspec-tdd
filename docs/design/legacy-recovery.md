# Design: recovering the specs of a legacy project

- Status: draft, revision 3 (2026-12-01).
- Target: pack versions 0.12.0 to 0.14.0; Mikado in a later design.
- Review: first EGM review on revision 1, answered in revision 2; second review before 0.13.0.

## Context

openspec-tdd applies OpenSpec changes test first. It assumes that `openspec/specs/` describes what the code does. A
legacy project has no such specs, and often no domain model, no layers and few tests. Its entities are anemic (they
hold data and no behaviour): helpers and managers write their state, and the framework composes the code through
configuration files and strings.

This design adds a legacy track to the pack. You recover the main specs of an existing project from its code and
review them as an ordinary change. You then refactor the code in small TDD changes, each protected by a golden master
(a test that records what the current code outputs for chosen inputs and fails when that output changes).

The track maps discovery onto OpenSpec:

| Discovery | OpenSpec |
|---|---|
| Bounded context | Capability (`openspec/specs/<capability>/spec.md`) |
| Use case | Requirement |
| Golden master case | Scenario |
| Finding at `low` confidence (D7) | Open question in the `design.md` of the change |

## Glossary

- **Open point**: a question the discovery report names for a person to settle, because no tool settles it.
- **Hot spot**: a file that changes often and is complex (change count times complexity), a refactoring priority.
- **Gate**: a check of `flow.sh gate <name>` that fails a workflow with code 30. This design cites `scope` (files
  outside the write scope of the command), `validation` (`openspec validate --strict`), `deltas`, `dod` (the
  Definition of Done section of `tasks.md` is readable), `manual` and `levels`.
- **EGM review**: the seven review agents of `flow-review`.
- **Seam** (Michael Feathers): a place where you can change the behaviour of code without editing it there, such as
  a constructor argument or an overridable method.
- **Strangler fig**: new code grows around the old one, behind a routing point, until the old code has no caller.
- **Anti-corruption layer**: a translation layer that keeps the model of one context out of another.

## Goals

- Recover the main specs of a project from its code, as changes that people review and accept.
- Pin the behaviour of a use case with a golden master before any extraction, rename or move.
- Give each finding a location (`file:line`), a source, a confidence and its justification.
- Produce the same tool findings (`source` other than `agent`) from one run to the next on the same commit.

## Non-goals

- Deleting dead code. The track classifies candidates; a person decides.
- Writing `openspec/specs/` directly. Recovered specs go through the change cycle.
- Reading production logs. The track has no access to them.
- Mikado refactoring, left to a later design.
- An Event Storming board written from the findings, left until a board tool can import it.

## Decisions

### D1. What a tool does and what the agent does, step by step

Each step calls an existing tool when one exists: static analysis, a dead code detector, `git log`, the console of the
framework, the Composer class map, coverage, an Xdebug trace. These tools return the same result for the same commit
and run faster than an agent. An agent step exists only where tooling falls short, and it works on the files the tools
wrote. Each agent part below names the gap that justifies it. The pack already applies this rule: its transitions
depend on the exit codes of tools.

The track runs in three stages:

1. `flow-recover step=discover` writes findings under `.awf/status/recover/` and changes no tracked file.
2. `characterize` pins each use case you select, on its own code branch, which you merge.
3. `flow-recover step=specs` reads the findings and the golden masters on the main branch, then calls `flow-propose`
   with a request built from them (D2).

Stage 1, `discover`:

| Step | Tool | Left to the agent |
|---|---|---|
| Frameworks | `recover.sh detect` (lock and version files) | Nothing |
| Entry points | Console of the framework (`debug:router`, `route:list`, merged Magento configuration), crontab, `RewriteRule` and nginx `location` lines, `git grep -P` with the dispatch patterns of the sheets | The meaning of a custom dispatch that `git grep -P` lists. A generic tool does not extract the discriminant of a hand-written `switch` |
| Write map | References of setters (static analysis), `git grep -P` for string accessors (`setData('key')`, array access, `__set`, `__call`), `UPDATE` statements, the database schema | Grouping state written together into candidate aggregates, with the invariants around it. No tool computes an invariant |
| Contexts | `recover.sh coupling` (files changed together), tables shared according to the write map, the dependency graph (deptrac, dependency-cruiser, `callgraph` for Go) | Vocabulary and the final grouping, which depend on the meaning of names. A grouping the tooled clues do not support becomes an open point |
| Composition | Dump of the service container, compiled metadata, merged configuration, the Composer class map, `recover.sh resolve` | The naming convention of an unknown framework, when the exact join fails |
| Dead code | Detector of the language (shipmonk/dead-code-detector, knip, `deadcode`, rustc warnings), `recover.sh dead-code` | An opinion on candidates classified as possible dynamic calls |

Stage 3, `specs`: the agent of `flow-propose` writes requirements and scenarios from the findings; no tool writes this
prose. `openspec validate --strict` and the existing gates check the result.

`characterize`:

| Step | Tool | Left to the agent |
|---|---|---|
| Inputs | Coverage and branches of the use case | Choosing input partitions, which no tool derives |
| Capture | Snapshot library of the language (spatie/phpunit-snapshot-assertions, vitest `toMatchSnapshot`, goldie, insta) | Writing the test |
| Stability | `reset` command (D6), then two runs and `recover.sh stable` | Masks for the fields `stable` reports as unstable (dates, ids), and only those |
| Guard | The test passes on the current code; coverage of the files of the use case; mutation when `mutation_cmd` is set in `.awf/languages.yaml` and a file of the use case matches `mutation` | Nothing |

When the snapshot library is missing, `characterize` stops with code 2 and names the package to install; it edits no
dependency file.

### D2. The change that carries the recovered specs

`flow-recover step=specs` calls `flow-propose` once per capability, with the change name
`docs-recover-<capability>` and a `request` built from the findings. The change then follows the existing cycle:
`flow-review`, `flow-accept`, `flow-sync`. Reusing `flow-propose` keeps its worktree (`docs/propose-<change>`), its
gates, its fix loop and its commit. Its tree holds only `openspec/changes/<change>/`, which the `scope` gate requires;
the golden masters live on their own branches (D1, stage 2).

The deltas only add requirements. When `openspec/specs/<capability>/` already exists, `step=specs` stops with code 30
for that capability and names it: you revise the existing spec with `flow-update`. A second run on a capability whose
change is not yet accepted also stops and names the change.

The change carries a `[docs]` review task and a Definition of Done whose criteria are marked `Manual`. Checked on
2026-12-01 on a throwaway repository with pack 0.11.0: the `validation`, `deltas`, `dod`, `manual` and `levels` gates
pass on such a change, and the task classifies as manual. The `scope` gate is still to run through `flow-propose`,
before 0.14.0.

The findings live under `.awf/status/recover/` of the main worktree, next to the reports of the other workflows; a
project ignores `.awf/status/` in git. The workshops and `/flow:brainstorm` already share `.awf/briefs/<change>.md`,
so findings do not go there.

### D3. Framework detection and the framework table

`recover.sh detect` writes `.awf/status/recover/frameworks.json`: one entry per directory, each with an ordered stack
from the base to the product.

```json
[{"dir": "app", "stack": [
  {"framework": "symfony", "version": "6.4.12", "group": "6", "proof": "app/composer.lock:812"},
  {"framework": "oro-platform", "version": "6.0.3", "group": "6", "proof": "app/composer.lock:2301"},
  {"framework": "oro-commerce", "version": "6.0.3", "group": "6", "proof": "app/composer.lock:2287"}]}]
```

Sources: `composer.lock`, `package-lock.json` (or `pnpm-lock.yaml`, `yarn.lock`), `app/Mage.php` for Magento 1,
`wp-includes/version.php` for WordPress.

The pack ships `references/frameworks/frameworks.yaml`, a table of defaults:

```yaml
oro-platform:
  extends: symfony
  groups:
    "6": {from: "6.0", to: "6.99", sheet: oro/6.md}
  tools:
    entry_points: php bin/console debug:router --format=json
  whitelist: [oro_entity_config, oro_entity_config_field]
```

`recover.sh` runs the tools of each level from the base up; an upper level replaces a command of the same tool below
it. Two products that extend the same level (OroCRM and OroCommerce in one lock file) both apply, in the order of
`frameworks.yaml`. A `whitelist` entry is a table name or a glob over table names (`oro_enum_*`). Your project replaces any default in `.awf/recover.yaml`, the file of D6, under `tools.<framework>.<tool>`, for a
console in a container or a non-standard path. This file stays separate from `.awf/languages.yaml`, whose parser reads
every top-level key as a language. A version outside every group, or an unknown framework, takes the generic entry
(`php-plain` or `node-plain`, marked `generic: true`), and `discover.json` names it.

The workflows do not branch on the framework, because awf conditions read the text output of a step. A new version
group is one entry and one sheet.

Version bounds come from the official documentation of each framework. Each bound cites the change that justifies it:
a command or option added or removed, a change in injection or in events.

Frameworks: Magento 1, Magento 2, Symfony 5 and later, the Oro family (OroPlatform, OroCRM, OroCommerce, Marello),
plain PHP, then Laravel 6 and later, WordPress, Express, NestJS and Akeneo PIM CE.

### D4. Selecting and delivering the framework sheets

Each framework has `references/frameworks/<framework>/common.md` and one sheet per version group, with five sections:
entry points; services and injection; how a string identifier resolves to a class
(`Mage::getModel('catalog/product')` to `Mage_Catalog_Model_Product`); magic accessors; events and observers. The
search patterns (`git grep -P` expressions) of each framework live in its sheets.

Checked on 2026-12-01 with awf 0.11.9 (the floor of the manifest) and 0.12.0: an agent step receives the text of
`SKILL.md` and the absolute path of the skill directory, without the files of `references/`; the agent reads them
with `Read`. A pack installed under the
home directory sits outside the project, where a sandbox hook can deny that read. `recover.sh sheets` therefore copies
the sheets of the detected stacks into `.awf/status/recover/sheets.md`, inside the project, and the prompt names that
file.

### D5. Subcommands of `recover.mts`

Each join of tool outputs is a subcommand of `scripts/recover.mts`, behind a `scripts/recover.sh` wrapper that adds no
logic, like `openspec-tasks.mts`. The shell and TypeScript scripts move to Go when the pack joins a monorepo; these
subcommands move with them. Every subcommand writes under `.awf/status/recover/`. Exit codes follow `flow.sh`: 0 done,
2 invalid input or missing tool, 30 a rule broken, 31 skipped (an optional input is absent).

| Subcommand | Input | Output | 30 when |
|---|---|---|---|
| `detect` | Lock and version files | `frameworks.json` | Never |
| `sheets` | `frameworks.json` | `sheets.md` | Never |
| `resolve` | String literals listed by `git grep -P` in code and configuration, the class map, the conventions of `frameworks.yaml`, an optional trace | `resolve.jsonl`: links string to symbol, `static`, `runtime` or both | Never |
| `coupling` | `git log --name-only`, bounded by `coupling.since` of `.awf/recover.yaml` (default: 2 years) | `coupling.jsonl`: file pairs with counts | Never |
| `dead-code` | Detector output, golden master coverage, `resolve.jsonl` | `dead-code.jsonl`, three classes | Never |
| `data` | `data` of `.awf/recover.yaml` | `data.jsonl`: column names and configuration keys of whitelisted tables | The source is inside the repository tree |
| `stable` | Two outputs of a golden master | The fields that differ | A field differs |

`resolve` takes string literals from `git grep -P`, a text search: a literal built at run time escapes it. A link
found by `git grep -P` alone stays at `medium` confidence at most; the trace confirms or rules it out. Text searches use
`git grep -P` because git is present wherever the pack runs; it needs a git built with PCRE, and it searches tracked
files unless `--no-index` is given.

Tests, in `scripts/recover.test.mts`: a stack of three levels; a version outside every group; two stacks in two
directories; an `extends` override; `resolve` with and without a trace; `dead-code` with each class; `data` on a dump
holding a table outside the whitelist, whose rows never reach the output; `stable` with and without a difference.

### D6. Project settings and data stored in the database

Part of the composition lives in the database: extended entity configuration in Oro, families and attributes in
Akeneo, EAV attributes in Magento. Your project declares its settings in `.awf/recover.yaml`, every key optional:

```yaml
data:
  kind: dump          # dump, database or fixtures
  path: /srv/dumps/shop.sql
  # for a database: dsn_env: RECOVER_DSN (the name of an environment variable that holds the DSN)
reset: bin/reset-test-data.sh   # run before each golden master capture
start: docker compose up -d app # starts the application for HTTP use cases
coupling:
  since: 2 years
tools:
  symfony:
    entry_points: docker compose exec app php bin/console debug:router --format=json
```

- `recover.sh data` reads only the tables of the whitelist in `frameworks.yaml`, and writes only column names and
  configuration keys, without values. No customer row enters a finding.
- `recover.sh data` reads a dump as text, without loading it into a server, and exits 30 when the dump sits inside the
  repository tree. No agent step receives the path of the dump. Whether awf can also deny that path to the `Read` tool
  of an agent is an open question (6).
- On a staging database, `recover.sh data` runs only `SELECT` on whitelisted tables. The pack cannot enforce
  read-only access: the documentation requires a read-only account, and `discover.json` repeats it.
- Tables that hold secrets, such as `core_config_data` in Magento, stay outside the whitelist. When a section is
  needed, `recover.sh data` reads only its configuration paths.
- Without a `data` source, each element stored in the database becomes an open point.
- `characterize` stops with code 2 when a use case writes and `reset` is missing: two captures of a use case that
  writes read different states.

### D7. Findings

Each step writes `.awf/status/recover/<step>.jsonl`, one finding per line, and `discover.json` sums them up per step
(ran, skipped with its reason, count per confidence):

```json
{"id": "W-12", "kind": "write", "file": "app/code/Shop/Helper/Order.php", "line": 88,
 "source": "git-grep", "confidence": "medium", "justification": "setData('status') found by text search"}
```

| Confidence | Condition |
|---|---|
| `high` | Two independent tool sources, the trace counting as one |
| `medium` | One tool source |
| `low` | An agent inference only |

A `low` finding never becomes a requirement: it becomes an open question in the `design.md` of the change. A
requirement whose scenarios come from code reading, without a golden master, is listed there too.

### D8. Skills

- `legacy-discovery`: the method of D1 to D7, how to read each tool output, the confidence rules, the sheets.
- `legacy-refactoring`: golden master and characterization before any extraction, rename or move; seams; the
  catalogue extract, rename, simplify, move, abstract; strangler fig with an anti-corruption layer per context; branch
  by abstraction; hot spots; subdomain classification and the context map.

Both are written for this pack, without text from skill collections whose licence is unknown. The Oro sheets reuse my
own notes on OroCommerce 5.0 to 7.0, with each version bound checked in the official documentation. Until 0.14.0, you
use them in an interactive session, such as `/flow:explore`.

## Releases

The table of the steps of each workflow (allowed tools, routing of exit codes, timeouts) is written at the start of
its release: `characterize` in 0.13.0, `flow-recover` in 0.14.0. A second EGM review of this design runs before
0.13.0, the first release with code.

| Pack version | Content | New files |
|---|---|---|
| 0.12.0 | Skills (D8); sheets: `common.md`, plain PHP, generic path, Magento 1, Magento 2, Symfony 5+, the Oro family; `frameworks.yaml` (D3, D4) | `skills/legacy-discovery/`, `skills/legacy-refactoring/` |
| 0.13.0 | `characterize` (D1, D6), standalone: its inputs are a use case name, its entry point and its files; `recover.mts` with `detect`, `stable` | `workflows/characterize.yaml`, `scripts/recover.mts`, `scripts/recover.sh`, `claude-plugin/commands/characterize.md` |
| 0.14.0 | `flow-recover` (D1, D2, D5 to D7); the rest of `recover.mts` | `workflows/flow-recover.yaml`, `claude-plugin/commands/recover.md` |
| Later | Laravel, WordPress, Express, NestJS, Akeneo sheets, one small release each | Sheets |

Each release bumps `version` in `manifest.yaml` and `PACK_VERSION` in `claude-plugin/scripts/setup.sh`, and adds its
workflows to `workflows:` in the manifest. A release that adds a plugin command also bumps the plugin version in
`plugin.json` and the command list checked by `scripts/claude-plugin.test.mts`.

## Risks and open questions

1. Tower (the MCP server of awf) is not documented in a pod, and graft 0.1.3 (a code index over MCP) offers neither a
   call graph nor dead code detection. Nothing depends on them; one that runs in the pod becomes a command in
   `.awf/recover.yaml`.
2. An Xdebug trace slows the golden master. The trace is optional; without it, `resolve` links stay `static`.
3. shipmonk/dead-code-detector is a PHPStan extension, so the project needs PHPStan. Without a detector, `dead-code`
   exits 31 and `discover.json` names the missing tool.
4. The whitelist of each framework version must match its schema; a missing table becomes an open point.
5. A project too large for one run: `flow-recover` takes an optional directory input to recover one area at a time.
6. Whether awf passes a deny rule for a path to the `Read` tool of an agent step. Without it, the dump stays outside
   the tree and outside every prompt.
7. `git grep -P` in the runner image: its Debian git depends on libpcre2, but the command has not run in the image
   itself. To check before 0.14.0.
8. Framework tools (n98-magerun, n98-magerun2, the PHP of the project, the Magento 1 dump script) are dependencies
   of the project, present in its own runner image or on its machine. A missing tool makes its step exit 31, and
   `discover.json` names it.
9. Agent decisions (groupings, partitions) vary from one run to the next. Storing them per commit under
   `.awf/status/recover/` and reusing them on a re-run is possible; it is left out until a re-run shows the need.
