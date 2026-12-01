# Format of a framework sheet

Each framework has a directory `<framework>/` (kebab-case id, the key of `frameworks.yaml`) with `common.md`, which
holds what holds for every supported version, and one file per version group, named after the group (`5-6.md`,
`7.md`). A group sheet holds only what differs from `common.md`.

Both kinds of sheet use these sections, in this order. A section with nothing to say for the group is omitted from the
group sheet, never from `common.md`.

```markdown
# <Framework name>, <versions covered>

Applies to: <versions>. Detected by: <package in composer.lock or package-lock.json, or file and pattern>.
Extends: <framework id of the level below, or "nothing">.

## Entry points
Where routes, controllers, CLI commands, cron jobs, message consumers and other entry points are declared; the
command that lists them in resolved form, with its output format; `git grep -P` patterns for dispatch the command does not
see.

## Services and injection
Where services are declared and wired; the command or compiled file that gives the resolved container.

## String identifiers to classes
How a string (service id, alias, factory name, route name, class alias) resolves to a class or a file, with one
worked example; the class map or compiled file that settles it.

## Magic accessors
Magic methods and generic accessors that write state (`__get`, `__set`, `__call`, `setData`, array access); the `git grep -P`
patterns that find their string keys.

## Events and observers
Where listeners, subscribers, observers and hooks are declared; the command that lists them resolved.

## Data stored in the database
Tables that hold structure or configuration the code depends on (whitelist), and tables that hold secrets (excluded;
read configuration paths only). Column names only, never values.

## Version bounds
One line per bound: the version, the change that justifies it (a command or option added or removed, a change in
injection or events), and the URL of the official documentation or changelog that states it.
```

Search patterns are PCRE, run with `git grep -P -n -e '<pattern>'`: git is present wherever the pack runs. `git grep`
searches tracked files; a path that git does not track (often `vendor/`) takes `--no-index`. A pathspec glob is written
`':(glob)<glob>'`, without braces.

Writing rules: English; reference tone (describe, no advice, no analogy); present tense; no em dash; every command,
option, file path and table name is checked in the official documentation of the version it applies to, and a fact
that cannot be checked is marked `(unverified)`.

Each sheet directory comes with its entry in `frameworks.yaml`:

```yaml
<framework-id>:
  name: <display name>
  generic: true                      # only for php-plain and node-plain, the fallback entries
  extends: <framework-id>            # omitted for a base framework
  detect:
    composer: [<package>, ...]       # any of them in composer.lock
    npm: [<package>, ...]            # any of them in package-lock.json, pnpm-lock.yaml or yarn.lock
    file: {path: <path>, version: <regex with one capture group>}
  groups:
    "<group>": {from: "<min version>", to: "<max version, or empty for open>", sheet: <framework-id>/<group>.md}
  tools:                             # defaults; a project overrides them in .awf/recover.yaml
    entry_points: <command>
    container_dump: <command>
    events: <command>
    classmap: <command>
  config_files:                      # one line per configuration file type that declares entry points or writes
    <type>: <glob>
  whitelist: [<table>, ...]        # a table name or a glob over table names (oro_enum_*)
  secrets: [<table>, ...]
```
