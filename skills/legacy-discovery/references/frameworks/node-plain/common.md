# Node.js without a known framework, every version

Applies to: a JavaScript or TypeScript directory where no framework of `frameworks.yaml` is detected, and any version
outside every group of a detected Node framework. Detected by: `package.json` and no framework package in the lock
file. Extends: nothing.

## Entry points

- `package.json`: `main`, `bin`, `exports` and the `scripts` entries (`start`, workers, scheduled jobs).
- HTTP servers created with `http.createServer`, `https.createServer` or a router object: each `if`/`switch` on
  `req.method`, `req.url` or a parsed path is a dispatch point.
- Command-line programs: `process.argv`, and argument parsers (`commander`, `yargs`, `minimist`) whose commands and
  options are declared in code.
- Scheduled and queued work: `setInterval` at module level, `node-cron` schedules, queue consumers (`bull`, `bullmq`,
  `amqplib`), and the `crontab` entries that start a script.
- `require()` or `import()` of a path built from a variable: the variable is the discriminant.

`git grep -P` patterns:

```text
createServer\s*\(
req\.(method|url|path)\b
process\.argv
\.command\s*\(\s*['"]
\brequire\s*\(\s*[^'")]
\bimport\s*\(\s*[^'")]
```

## Services and injection

No container by default. Modules export singletons, and `require` or `import` is the wiring: the module graph of each
entry point (madge or dependency-cruiser, with JSON output) gives it.

## String identifiers to classes

Module specifiers resolve through `package.json` `exports`, `imports` and the `paths` of `tsconfig.json`. Dynamic
sites: `require(variable)`, `import(variable)`, `obj[name]()`, lookup tables of handlers keyed by string.

```text
\[\s*[a-zA-Z_]+\s*\]\s*\(
```

## Magic accessors

`Proxy` handlers (`get`, `set`), `Object.defineProperty`, and plain objects used as records
(`record[key] = value`, `Object.assign(record, ...)`). A write through a computed key is found by text search: the
finding says so.

```text
new\s+Proxy\s*\(
Object\.(defineProperty|assign)\s*\(
\bUPDATE\s+[`"]?[a-z_]+
```

## Events and observers

`EventEmitter`: `.on(`, `.once(`, `.addListener(` with a string event name, and the matching `.emit(` calls. The pair
(emit site, listener) is a link; an event name built at run time is found by the trace only.

```text
\.(on|once|addListener)\s*\(\s*['"]
\.emit\s*\(\s*['"]
```

## Data stored in the database

No framework table. The schema from the migrations of the repository, or from the database, is the structure.

## Version bounds

None: this sheet holds for every Node.js version.
