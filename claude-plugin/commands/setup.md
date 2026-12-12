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

3. If the list holds `Propose: languages`, draft the registry once the `Fix:` commands are done (the reference
   material comes with the pack):
   - Read the reference material of the installed pack: `.awf/workflow-packs/openspec-tdd/examples/languages.yaml`
     (the meaning of every key in its header, PHP, TypeScript, Three.js and Go entries) and
     `.awf/workflow-packs/openspec-tdd/examples/languages-rust.yaml` (Rust).
   - Inventory the languages of the repository and the directory of each one. For each, find the test tools already
     in place in the project's own files (composer.json, package.json, Makefile, go.mod, Cargo.toml, pyproject.toml,
     CI configuration, compose files, wrapper scripts): test runner and its configuration (phpunit.xml,
     vitest.config.*, jest.config.*), a command that runs only the given test files with a JUnit report, static
     analysis, linters, mutation testing, architecture checks.
   - Propose one entry per language: workflow, dir, tests and mutation patterns, levels when the tests are split by
     level, test, red, report, strip, checks, review_steps, last, merge_checks, and the keywords that classify tasks.
     Use only commands that exist in the repository; leave out a key whose tool the project does not have. Derive the
     keywords from stable parts of the project (directory names, layers, frameworks, tools), not from the names of
     today's classes or business terms. Show the proposal as YAML, then list the tools found, the keys left out and
     why, and the language keys whose `workflow` has no `tdd-slice-*` workflow in the pack.
   - When the repository has no test tool at all, say so and ask which language and test runner to set up; do not
     invent commands.
   - Ask the user to approve or amend the proposal. Write `.awf/languages.yaml` only after the approval.

4. Run the command of the first line of the check (`Check again with: ...`). If it lists new `Fix:` lines (a registry
   with `proofs` needs zpm), go back to step 2 for those lines; otherwise give its result. If `awf` or `zpm` was
   installed in a folder that is not in the PATH, the install command says so: repeat that line.

**Guardrails**
- Run only the check and the `Fix:` commands it prints, unchanged.
- Do not install anything the check does not list. The only file you write is `.awf/languages.yaml`, after the user
  approves it; do not run the commands you propose, and do not edit any other file.
