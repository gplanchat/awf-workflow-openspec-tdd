---
name: legacy-discovery
description: Method to recover use cases, aggregates and bounded contexts from the code of a legacy project, from the output of tools first, with a location, a source and a confidence for each finding.
---

# Discovering a legacy project

Applies to a project without specs, often without a domain model, layers or tests. The goal is a set of findings from
which the main specs (`openspec/specs/<capability>/spec.md`) are written: a bounded context becomes a capability, a use
case a requirement, a golden master case a scenario, and a finding at `low` confidence an open question.

## Tools first

Each step starts from the files that tools wrote under `.awf/status/recover/`. Run no command that a tool already ran,
and never redo by reading code what a tool output settles. Read code only to interpret what a tool lists and cannot
explain: the meaning of a custom dispatch, a grouping, an invariant, a name.

The framework sheets of the detected stacks are in `.awf/status/recover/sheets.md`, from the base of each stack to its
product (for example Symfony, then OroPlatform, then OroCommerce). When that file is absent, read the sheets of
`references/frameworks/` in this skill: `frameworks.yaml` names the sheet of each framework and version group. A
directory with no detected framework uses `php-plain` or `node-plain`.

## Findings

One finding per line, in the `.jsonl` file of the step:

```json
{"id": "W-12", "kind": "write", "file": "app/code/Shop/Helper/Order.php", "line": 88,
 "source": "git-grep", "confidence": "medium", "justification": "setData('status') found by text search"}
```

| Field | Content |
|---|---|
| `kind` | `entry-point`, `write`, `aggregate`, `context`, `link`, `dead-code`, `open-point` |
| `file`, `line` | The location that proves the finding. A finding without a location is an `open-point` |
| `source` | The tool that produced the evidence (`git grep -P`, `debug:router`, `trace`, `git-log`...), or `agent` |
| `confidence` | `high`: two independent tool sources, the trace counting as one. `medium`: one tool source. `low`: an agent inference only |
| `justification` | Why the evidence supports the finding. A key found by text search says so |

A `low` finding never becomes a requirement. It becomes an open question in the `design.md` of the change.

## Use cases: dispatch points

A use case starts wherever an input chooses which code runs. Routes are one kind; legacy code has many others:

- a `switch` or `if` chain on the HTTP method, on `$_GET['action']` or a request field;
- the options and arguments of a command-line program;
- an `include` or `require` built from a variable;
- rewrite rules (`.htaccess`, nginx `location`);
- routes stored in a database table;
- cron jobs, message consumers, observers and listeners declared in configuration.

Each branch is a candidate use case, recorded with its discriminant (the value that selects it). The resolved lists of
the framework commands are `high` or `medium` findings; a branch found by an `git grep -P` pattern of the sheets is `medium`; its
meaning, when you infer it from the code, is `low` until a golden master pins it.

## Aggregates: the write map

Class names prove nothing. In anemic models, helpers, managers, services, `Data` and `Util` classes write the state of
entities. A generic name (`Manager`, `Helper`, `Service`) is never a clue.

For each column or property, list what writes it: setters, `setData('key')`, `__set` and `__call` setters, array
access, `UPDATE` and `INSERT` statements. A candidate aggregate is state written together, in the same use case or
transaction, plus the invariants checked around those writes, wherever they are. Writes through a string key are found
by text search: say so in the justification.

## Bounded contexts

Group by four clues, each from a tool output:

1. vocabulary: the terms of names, routes, tables and messages;
2. tables: shared or not, from the write map;
3. the dependency or call graph;
4. change coupling: files modified together, from `coupling.jsonl`.

A grouping that two clues support is a candidate context. A grouping that the tooled clues do not support becomes an
`open-point`, named in the report for a person to settle.

## Composition by configuration

Frameworks wire code through configuration and strings: service ids, class aliases, factory names, event names. The
sheets say where each framework declares them and which command resolves them. For an unknown framework:

- statically, `resolve.jsonl` links each string literal of code and configuration (XML, YAML, INI, JSON, PHP arrays)
  that matches a class, a file or a function, in full or by a detected convention; dynamic sites (`new $class`,
  `call_user_func`, `$container->get('id')`, `include` of a variable) are listed with them;
- at run time, the trace taken during the golden master confirms or rules out each link.

A convention you infer from several resolved examples is `low` until `resolve` applies it and the trace confirms it.

## Dead code

`dead-code.jsonl` classifies each candidate of the language detector:

- unreachable statically;
- never run by the characterization tests;
- possible dynamic call: a string literal matches its name.

Give an opinion only on the third class, with the string literal and its location. Nothing is deleted on these
findings alone.

## Data stored in the database

When the project declares a data source, `data.jsonl` holds column names and configuration keys of the whitelisted
tables, never values. Do not open the dump or query the database yourself. Without a source, each element the sheets
place in the database is an `open-point`.

## What you write

- The findings of the steps left to you, in the `.jsonl` file the prompt names.
- No file outside `.awf/status/recover/` during discovery.
