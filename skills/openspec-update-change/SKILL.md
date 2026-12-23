---
name: openspec-update-change
description: Update an OpenSpec change by revising its existing planning artifacts and keeping them coherent with one another. Use when the user wants to revise a change's plan, fold new decisions into it, or reconcile its artifacts after an edit. Never edits code.
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.7.0"
---

Revise a change's existing planning artifacts and keep them coherent. Never edit code.

**Store selection:** If the user names a store (a store is a standalone OpenSpec repo registered on this machine) or the work lives in one, run `openspec store list --json` to discover registered store ids, then pass `--store <id>` on the commands that read or write specs and changes (`new change`, `status`, `instructions`, `list`, `show`, `validate`, `archive`, `doctor`, `context`, `view`). Other commands do not take the flag. Hints printed by commands already carry the flag; keep it on follow-ups. Without a store, commands act on the nearest local `openspec/` root.

**Input**: Optionally specify a change name. If omitted, check if it can be inferred from conversation context. Outside `flow-update`, if vague or ambiguous you MUST prompt for available changes.

**Steps**

1. **Select the change**

   If a name is provided, use it. Otherwise:
   - Infer from conversation context if the user mentioned a change
   - Auto-select if only one active change exists
   - If ambiguous, run `openspec list --json` to get available changes sorted by most recently modified, and, outside `flow-update`, ask the user to select one

   When prompting, present the top 3-4 most recently modified changes as options, showing:
   - Change name
   - Schema (from `schema` field if present, otherwise "spec-driven")
   - Status (e.g., "0/5 tasks", "complete", "no tasks")
   - How recently it was modified (from `lastModified` field)

   Mark the most recently modified change as "(Recommended)" since it's likely what the user wants to update.

   Always announce: "Using change: <name>" and how to override (e.g., `/opsx:update <other>`).

2. **Get the change's artifacts**
   ```bash
   openspec status --change "<name>" --json
   ```
   Parse the JSON to understand current state. The response includes:
   - `schemaName`: The workflow schema being used (e.g., "spec-driven")
   - `artifacts`: Array of artifacts with their status ("done", "skipped", "ready", "blocked")
   - `isComplete`: Boolean indicating if all artifacts are complete
   - `planningHome`, `changeRoot`, `artifactPaths`, and `actionContext`: path and scope context. Use these instead of assuming repo-local paths.

   The artifact ids and paths come from the active schema - do NOT assume them, and do NOT branch on hardcoded artifact names. Custom schemas must work unchanged.

   The files to edit are `artifactPaths.<id>.existingOutputPaths` - the concrete files that exist on disk, already glob-expanded for glob artifacts (e.g. `specs/**/*.md`). Do NOT write to `resolvedOutputPath`: for a glob artifact it is still the glob pattern, not a real file.

3. **Understand the request**
   - If the user asked for a specific revision ("the design now uses X"), that is the starting edit.
   - If they only said "update" / "make this coherent", treat it as a coherence review: read the existing artifacts and check them against each other for contradictions, gaps, and duplication.

4. **Read and reconcile**
   - Read the artifact(s) the request touches and the change's other existing artifacts.
   - Apply the requested edit. Then check every other existing artifact against it - in ANY direction: an edit to a later artifact may require revising an earlier one, not only the other way around. Build order is a useful reading order, not a constraint on which artifacts may be revised.
   - Note everything that is now inconsistent, missing, or contradictory.
   - Revise only files that already exist (`existingOutputPaths`). Do NOT create artifacts that don't exist yet, and do NOT invent new files under a glob artifact - note them and point the user to `/opsx:continue` to create them.
   - If the change is already coherent, say so and make no edits.

5. **Confirm and apply, one artifact at a time**
   - Show each proposed revision and why. Outside `flow-update`, write only after the user confirms.
   - If the user rejects a revision, do not write it - leave that artifact unchanged.
   - When a substantial rewrite is needed, get that artifact's rules and template first:
     ```bash
     openspec instructions <artifact-id> --change "<name>" --json
     ```

6. **Point to the next step (guidance only - NEVER act on it)**
   - Artifacts still missing -> suggest `/opsx:continue` to create them.
   - Change already implemented (tasks checked off / already applied) -> the code may no longer match the revised plan; suggest `/opsx:apply` to carry the delta into code.
   - Everything done and implemented -> suggest `/opsx:archive`.

**Output**

After each invocation, show:
- Which artifacts were revised (and which proposed revisions were rejected)
- Anything deferred to `/opsx:continue` (not-yet-created artifacts or files)
- Where the change stands and the recommended next command

- **Deleting a file**: when the request drops a file of the change, such as the delta `specs/<capability>/spec.md` of a capability the change no longer touches, delete it with `git rm <path>`; emptying it with Write leaves the file in place. Delete only files under `openspec/changes/<change>/`: the `scope` gate fails on any other path.
- **Definition of Done**: when the revision changes what "done" means (a new capability, a new language touched, a removed requirement), revise the `## Definition of Done` section of `tasks.md` too: add, rewrite or remove the criteria `D<n>` and their `Verified by: \`<command>\`` so they still match the specs and the design. Never tick a criterion while revising. The final review of `/flow:apply` runs the criteria of the Definition of Done before the merge into `main`: write no criterion that needs the merge, `/flow:sync` or `/flow:archive`. The `premerge` gate of `flow-propose` and `flow-update` fails on one that runs `flow.sh gate synced`. Remove such a criterion when the change already has one.
- **Manual tasks**: a task without slices ends its line with `Verified by: \`<command>\`` (or `Vérifié par : \`<command>\``), the command that decides whether its box gets checked, or with `Verified by: Manual` when no command exists. The `manual` gate of `flow-propose` and `flow-update` fails on a manual task with neither; without a command, `flow-apply` leaves the task open.
- **Test strategy**: when the revision adds or changes a scenario, update the test strategy: `design.md` ends with a `## Test strategy` section: for each scenario of the specs, the test level that proves it (unit for a domain rule, functional for a use case with in-memory adapters, integration for an adapter against the real service) and why. Choose the lowest level that proves the behaviour. Each slice of a language that declares `levels` in `.awf/languages.yaml` carries its level next to its language tag, `  - [ ] 2.1.1 [php] [unit] text`, and one slice holds the tests of one level: a task that needs a unit and an integration test gets two slices. The `levels` gate of `flow-propose` and `flow-update` fails on a slice without a level.
- **EGM review**: `flow-review` then checks the change against the standards of the Elephant-Goldfish Model (`feature-spec-standard.md` and `implementation-readiness-standard.md` of the EGM plugin). Write for that bar: `proposal.md` states the problem, the goals and the non-goals; `design.md` lists the alternatives considered and the reason each one is rejected, then the risks and limits (failure modes, security, scale) with their mitigation; `tasks.md` leaves no design choice to the implementer (schema, API path, dependency, handling of a new edge case are decided in the change).
- **Missing decision**: inside `flow-update`, nobody answers. The workflow gives the name of the change, and the request is the confirmation of the edits it settles: write them without waiting. When a decision is missing (the request is empty, contradicts the existing change or a decision already taken, or leaves open a structuring choice that nobody made), write `.awf/status/missing-decision.md` before you create or change any artifact, then stop. Its first line starts with `Decision:` and names the missing decision, its second line starts with `Question:` and gives the question to ask. For a missing decision, writing the file replaces asking the user. A request that changes the intent of the change contradicts the existing change: write the file instead of recommending a fresh start. Do not write this file for a choice that the repository or the request settles, or that you can make and record in `design.md`, and never write it when fixing a gate.

**Guardrails**
- Planning artifacts only - NEVER edit implementation code. If the revised plan implies code changes, stop and point to `/opsx:apply`.
- Use the artifact ids and paths reported by `openspec status`; never branch on hardcoded artifact names.
- Edit only the concrete files in `existingOutputPaths`; never write to a glob `resolvedOutputPath`.
- Do not advance the build frontier: no new artifacts, no new files under glob artifacts - that is `/opsx:continue`'s job.
- Outside `flow-update`, confirm every edit with the user before writing.
- Outside `flow-update`, if the request changes the change's *intent* rather than refining it, recommend starting fresh with `/opsx:new` (the "Update vs. Start Fresh" heuristic).
- `/opsx:continue` and `/opsx:new` may not be installed (core profile). When suggesting one that is unavailable, point to the CLI instead: `openspec status --change "<name>" --json` shows the next artifact and `openspec instructions <artifact-id> --change "<name>" --json` explains how to create it.
