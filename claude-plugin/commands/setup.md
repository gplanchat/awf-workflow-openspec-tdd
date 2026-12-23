---
description: Install what the /flow:* commands need (awf, the openspec-tdd pack, the language registry, and zpm when the project records pass proofs)
allowed-tools: Bash(bash ${CLAUDE_PLUGIN_ROOT}/scripts/setup.sh report), Read, Glob, Grep
---

Install what the /flow:* commands need: a git repository, awf in the version the pack requires, the `.awf/` folder of the project, the
openspec-tdd pack in the version the plugin calls, the language registry `.awf/languages.yaml`, and zpm when
`.awf/languages.yaml` lists pass proofs (a non-empty `proofs` key).

The check of the current repository:

!`bash ${CLAUDE_PLUGIN_ROOT}/scripts/setup.sh report`

**Steps**

1. If the check reads "Nothing is missing.", say so and stop.

2. Otherwise each line names a missing item and ends with `Fix: <command>` or `Propose: languages`. Show the list, then
   run the `Fix:` commands one at a time, in the order of the list. Each command asks for the user's permission: when
   the user declines one, skip it and go on with the next. When a command fails, quote its message and stop.
   For the line on a pack installed outside the project only, ask the user first whether to install the pack in the
   project (run its `Fix:`) or to keep the global one, which an agent confined to the project cannot read. To keep it,
   write the line `pack: global` in `.awf/commands.yaml` once the user approves (create the file if needed, keep its
   other lines), and skip the `Fix:`.

3. If the list holds `Propose: languages`, draft the registry once the `Fix:` commands are done (the reference
   material comes with the pack):
   - Read the reference material of the installed pack: `.awf/workflow-packs/openspec-tdd/examples/languages.yaml`
     (the meaning of every key in its header, PHP, TypeScript, Three.js and Go entries) and
     `.awf/workflow-packs/openspec-tdd/examples/languages-rust.yaml` (Rust). When `.awf/commands.yaml` has
     `pack: global` and the project has no copy of the pack, these files and `{pack_scripts}` are in
     `${XDG_DATA_HOME:-$HOME/.local/share}/awf/workflow-packs/openspec-tdd/`; when the session cannot read that folder,
     read the examples from the repository of the pack on GitHub (`gplanchat/awf-workflow-openspec-tdd`).
   - Inventory the languages of the repository and the directory of each one. For each, find the test tools already
     in place in the project's own files (composer.json, package.json, Makefile, go.mod, Cargo.toml, pyproject.toml,
     CI configuration, compose files, wrapper scripts): test runner and its configuration (phpunit.xml,
     vitest.config.*, jest.config.*), a command that runs only the given test files with a JUnit report, static
     analysis, linters, mutation testing, architecture checks.
   - Propose one entry per language: workflow, dir, tests and mutation patterns, levels, test, red, report, strip,
     checks, review_steps, last, merge_checks, and the keywords that classify tasks. Derive the keywords from stable
     parts of the project (directory names, layers, frameworks, tools), not from the names of today's classes or
     business terms.
   - For PHP, TypeScript, Go and Rust, the entry has every level of the example of that language, whatever the
     project has today:
     - the three test levels, unit, functional and integration: the `levels` table of the PHP, TypeScript and Go
       examples, and for Rust the keys `rust-unit`, `rust` and `rust-integration` of `languages-rust.yaml`. Fit the
       patterns to the project's test layout; when its tests are not split by level, take the convention of the
       example and make the unit pattern also match the existing test files, as the Go example does;
     - every tool of the example's `review_steps`, with `mutation` and `mutation_cmd` when the example has them:
       PHP phpstan, psalm, deptrac, phpunit, infection; TypeScript tsc, eslint, depcruise, vitest, stryker; Go govet,
       gotest, gointegration; Rust fmt, clippy, unit, functional, integration;
     - its `merge_checks`.
     Use the project's own command for a tool it already has. For a tool or a level it does not have, keep the level
     with the example's command fitted to the project's paths, and mark it in the list below.
     For another language, use only the commands that exist in the repository and leave out a key whose tool the
     project does not have.
   - Show the proposal as YAML, then list: the tools found; each level whose tool is missing, with what the project
     needs for it (the install command of the dev dependency, the configuration file, the test folder or naming of
     the level); the keys left out and why; and the language keys whose `workflow` has no `tdd-slice-*` workflow in
     the pack. A level whose tool is missing fails its review until the tool is installed: say so.
   - When the repository has no test tool at all, say so and ask which language and test runner to set up; do not
     invent commands.
   - Ask the user to approve or amend the proposal. Write `.awf/languages.yaml` only after the approval. Then offer
     the install commands of the missing tools, one at a time: each runs only once the user approves it. Judge an
     install by its exit code, never by the end of its output (do not pipe it into `tail` or `grep`), then check
     that the tool's binary exists (`vendor/bin/phpstan`, `node_modules/.bin/stryker`). When it fails, quote its
     error: a package manager that cannot authenticate (composer: "Could not authenticate against github.com") needs
     a credential that the user fixes, outside the project.
   - Run each command of the registry once, from the root of the repository: `test`, `red`, every command of
     `checks` and of `merge_checks` (the same command once), and `mutation_cmd`. Replace the marks first: `{files}`
     with one existing test file of the language, `{report}` with the value of `report`, `{sources}` with one
     production file that a `mutation` pattern matches, `{cpus}` with 1, `{mem_wrap}` with nothing, `{root}` with
     the root, `{scripts}` with `.awf/scripts` and `{pack_scripts}` with `.awf/workflow-packs/openspec-tdd/scripts`
     (with `pack: global`, the `scripts` folder of the global pack given above);
     a check whose value is another key (`'{mutation}'`) runs that key's command. Stop a command after 10 minutes.
     Report a table: language, level, command, passes or fails, and for a failure its cause read from the output and
     what the project needs (a dev dependency, a configuration file, a type package). `red` passes when it exits with
     0 and writes the JUnit report named by `report`. A test command fails when it runs no test, even with exit
     code 0: PHPUnit prints "No tests executed!" for a `--testsuite` that `phpunit.xml.dist` does not declare, and
     the project then needs that suite. Do not fix the project yourself: offer the install
     commands of the table, each after the user approves it, then run the failing commands again. Offer commands that
     need no terminal (`npx depcruise --init oneshot`, not an interactive wizard such as `npm init @eslint/config`);
     when only an interactive one exists, give it to the user to run as `! <command>`. Pin a dev dependency to the
     major version that the installed tool accepts (`@eslint/js@^9` beside eslint 9) when npm reports ERESOLVE.

4. Run the command of the first line of the check (`Check again with: ...`). If it lists new `Fix:` lines (a registry
   with `proofs` needs zpm), go back to step 2 for those lines; otherwise give its result. If `awf` or `zpm` was
   installed in a folder that is not in the PATH, the install command says so: repeat that line.

**Guardrails**
- Run only the check and the `Fix:` commands it prints, unchanged.
- Do not install anything the check does not list, except the missing tools of step 3, each after the user approves
  its command. The only files you write yourself are `.awf/languages.yaml` and the line `pack: global` of
  `.awf/commands.yaml`, each after the user approves it; run the registry commands only once the registry is written,
  and do not edit any other file.
