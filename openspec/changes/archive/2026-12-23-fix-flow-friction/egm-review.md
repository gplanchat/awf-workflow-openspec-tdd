# EGM review of fix-flow-friction

Blockers: 0, Majors: 8, Nits: 23.

## Blocker

## Major

- **issue (non-blocking):** The automatic commit of the review files is probably unnecessary. git merge, fast-forward or not, keeps unstaged and untracked files that the merge does not touch, and stops by itself when one would be overwritten. The two review files live in the folder of the change, which main normally does not modify while the proposal is open. The commit brings a requirement of its own, a commit failure message, a two-step state after a conflict, two scenarios and a listed risk. The alternatives table covers stashing and committing in flow-review, but not merging with these files left uncommitted.
  Scope: `specs/proposal-branch/spec.md:37-42,51-60; design.md D2 (update_branch, lines 135-141)`, reviewer zoom-out.
  Recommendation: Leave the two files uncommitted and run git merge directly, with the existing abort and message on failure. Remove the requirement "The files of a review are committed before the update", the scenario "A conflict after the commit of a review" and the commit code. Keep a check on other uncommitted files only if a case needs it beyond git's own overlap check. If the commit is needed, state the case where git merge fails without it.

- **issue (non-blocking):** The branch is updated only when a workflow starts from the root, but /flow:resolve starts flow-resolve inside the worktree whenever that worktree exists, and /flow:review does the same for the review. The update announced for flow-resolve is therefore not reached through its plugin command, and the outdated review of defect 2 can recur in the review and resolve loop. The design excludes the update inside the worktree and leaves the workaround to the README.
  Scope: `design.md:32-33 and 116-118; proposal.md:28-29; claude-plugin/commands/resolve.md step 5`, reviewer zoom-out.
  Recommendation: Have step 5 of resolve.md start flow-resolve from the root, then run it again in the worktree, as update.md, sync.md and archive.md already do. Otherwise, remove flow-resolve from the stated goal and say that the review and resolve loop does not receive main.

- **issue (non-blocking):** The design drops to implementation level. It contains the full body of update_branch, the full TypeScript of unreadBoxes with its regular expressions, the xargs call of the counts, and a table of five sentence replacements in a skill file. A reader has to review code to find the decisions (order of the checks, merge policy, reuse of the parser patterns), and the code will differ from the scripts after the first correction.
  Scope: `design.md:80-108, 127-149, 218-230, 261-266`, reviewer zoom-out.
  Recommendation: Replace the two code blocks with the contract of each command: inputs, order of the checks, exit codes and messages. Keep the rule that the gate reuses the parser patterns, and replace the table of sentences with the rule that every instruction waiting for a user applies outside flow-update only. Leave the code to the slices.

- **issue (non-blocking):** The message says to answer "in the request", and flow-resolve repeats it as it is. flow-resolve has no `request` input: it builds the request of flow-update from `fixes` or from the findings. The design does not say where the user of flow-resolve puts the answer. For resolve.md it says only to quote the file, while propose.md and update.md get the full procedure (ask the question, give the command to run again). The Susan message has the same gap.
  Scope: `design.md:52-56 and 73-76, D1; design.md:110-112 (resolve.md); specs/change-drafting/spec.md:24-33; tasks.md:16 (task 1.3)`, reviewer comprehension.
  Recommendation: State how to go on after a stop of flow-resolve: which input carries the answer, and that `fixes` replaces the findings, so the approved fixes must be repeated with the answer. Put it in the message of `update_failed`, in step 5 of resolve.md and in the README text of task 1.3.

- **issue (non-blocking):** The scenario "A branch without a worktree" promises a new worktree with the latest `main` and states no other condition. The design keeps the existing checks of `init` before the update, and the current check in scripts/flow.sh looks for the change only in the root and in an existing worktree, not on the branch. The scenario therefore holds only when `main` already has the change. A fresh reader cannot tell whether the unmerged case is meant to work.
  Scope: `specs/proposal-branch/spec.md:22-24; design.md:169-171, D2`, reviewer comprehension.
  Recommendation: Either add to the scenario that the change is also on `main`, and say in the design that an unmerged branch without a worktree still exits with 2 and how to recover (git worktree add), or make the check of `init` look for the change on the existing branch and add that scenario.

- **issue (non-blocking):** The update and the archived-change check assume that the proposal branch reaches main through a merge commit. README.md:454 says that the branch of a Susan run is merged through a pull request, and a forge can squash or rebase it. The branch then never becomes an ancestor of main, so the fast-forward case does not apply. A merge can also bring an archived change back into openspec/changes, which defeats the check. Neither the risks nor the scenarios mention this case. This follows from git merge semantics and was not reproduced.
  Scope: `design.md D2:155-171; specs/proposal-branch/spec.md:11-16 and 66-71`, reviewer design.
  Recommendation: Also stop when the base branch holds openspec/changes/archive/<date>-<change>, checked before the merge. Add a scenario for a squash-merged then archived change. Otherwise, state as a constraint that proposal branches must be merged with a merge commit.

- **issue (non-blocking):** The goal lists flow-resolve among the workflows that work on a branch holding the latest main when started from the root. The plugin command /flow:resolve always starts it in the worktree when that folder exists, where the update is skipped. The documented path for fixing review findings therefore never gets the update, although the second defect of the proposal is a review of an outdated branch. The only mitigation is a README sentence about starting from the root, which this command does not follow.
  Scope: `design.md:32-33 and D2; proposal.md:28-29; claude-plugin/commands/resolve.md, step 5`, reviewer design.
  Recommendation: Have /flow:resolve start flow-resolve from the root first, then run again in the worktree as /flow:update does. Alternatively, have it warn when the branch is behind the base branch. If the gap is deliberate, list it as a risk and say in resolve.md how to bring main in before resolving.

- **issue (non-blocking):** Task 1.2 and design D1 change the job line on an ambiguous input and the constraint on `.awf/status/` in openspec-writer, and one sentence of flow-agent.md. They leave two other instructions that forbid the same write: line 12 of openspec-writer ("Write only in `openspec/changes/<change>/`") and line 6 of flow-agent.md ("a write outside it fails the gate, and nothing is committed"). The drafting agent receives both texts together with the new rule, so its instructions contradict each other. The assertions of slice 1.2.1 check only that the new words are present, so they pass with the contradiction in place.
  Scope: `tasks.md:14-15 (task 1.2, slice 1.2.1); design.md D1, Instructions; skills/openspec-writer/SKILL.md:12; prompts/flow-agent.md:6`, reviewer codebase-details.
  Recommendation: In design D1 and task 1.2, add the exception to line 12 of openspec-writer and to the write-scope sentence of flow-agent.md: `.awf/status/missing-decision.md` is the only file to write outside the change, during the drafting step. In slice 1.2.1, assert that both sentences name this exception.

## Nit

- **nitpick (non-blocking):** The change groups five defects with separate causes, and no design decision depends on another. They share one acceptance, one Definition of Done and one review. A disagreement on the branch update, which is the riskiest part, delays the small fixes of the setup check, the boxes gate and the review folder.
  Scope: `proposal.md:3-33; tasks.md groups 1 to 5`, reviewer zoom-out.
  Recommendation: Split the branch update into its own change, or say in the proposal why the five fixes have to be accepted and released together.

- **nitpick (non-blocking):** The two files that /flow:resolve saves in .awf/status/egm/ are Markdown, so the *.json patterns of the counts never read them. The answers helper, its requirement and its two scenarios protect against a classification.json that no part of the described flow writes. The removal by name is enough to fix defect 5.
  Scope: `specs/egm-review/spec.md:12-21; design.md:263-266`, reviewer zoom-out.
  Recommendation: Name the producer of such a JSON file. If there is none, limit D5 to the removal by name and drop the requirement "The review reads only the answers of its reviewers".

- **nitpick (non-blocking):** The goal reads as if a workflow started from the root does its work there. Outside a Susan run it only opens and updates the worktree, then ends in failure and asks to run again inside it. The proposal never says so; only the design does (lines 11-13). The reader also has to deduce that the second run, inside the worktree, updates nothing.
  Scope: `proposal.md:28-29, Goals`, reviewer comprehension.
  Recommendation: Say in the proposal that a start from the root updates the branch, then stops and gives the command to run in the worktree, where the work is done without another update.

- **nitpick (non-blocking):** Several project terms are used without a definition or a link: Susan run (also called "run mode"), EGM, awf, and the waivers and their registry. The README defines a Susan run in "Run the workflows in a Susan run", but no file of the change points there. A newcomer learns from line 48 that a clone is discarded, not what Susan is or who starts the run.
  Scope: `proposal.md:21, 40 and 47-48; design.md:8, 54 and 173`, reviewer comprehension.
  Recommendation: At the first use of each term in proposal.md, add a half-sentence definition or a link to the matching README section, and use one name for a Susan run in the prose.

- **nitpick (non-blocking):** "Round 2" appears in the risks without an explanation of the review rounds: what starts a second round and what its diff compares. The proposal names the rounds only as a non-goal, so the reader cannot judge why the commits of `main` could matter to that diff.
  Scope: `design.md:300-302, Risks`, reviewer comprehension.
  Recommendation: Add a half-sentence: round 2 is the review that follows the answer `revise`, and its reviewers receive the diff of the change since the commit of round 1.

- **nitpick (non-blocking):** `{pack_scripts}` and "the reference material" are not defined in the change. They refer to the current text of claude-plugin/commands/setup.md, which the reader has to open to understand what moves.
  Scope: `design.md:207-209, D3`, reviewer comprehension.
  Recommendation: Say what each one is: `{pack_scripts}`, the placeholder that setup.md replaces with the scripts folder of the pack, and the files that step 3 reads as examples.

- **nitpick (non-blocking):** The goal says that drafting fails when a line of tasks.md holds a box that the tools do not read. A task written `- [X] 3.5` or `* [ ] 3.5` is not read by TASK_LINE and still passes the gate, which is the silent loss that the change sets out to remove. The risk entry states the gap without giving a reason or a mitigation.
  Scope: `design.md:310; proposal.md:31-32; specs/change-drafting/spec.md:49-50`, reviewer design.
  Recommendation: Widen the BOX pattern to these forms, for example `/[-*+] \[[ xX]\]/g`, and add a scenario. Otherwise, narrow the goal to `- [ ]` and `- [x]` and give the reason for the exclusion.

- **nitpick (non-blocking):** The three-line message of `flow.sh decision` is a blockquote without hard line breaks, so Markdown renders it as one paragraph and the line structure is lost. The text below it refers to "the first two parts" and "the last line". The other multi-line output, in D4, uses a `text` code block, so the two messages are formatted inconsistently.
  Scope: `design.md:50-52 (D1)`, reviewer structural.
  Recommendation: Put the message in a fenced `text` block like the one of D4, which also removes the need to escape `\<content of the file\>`.

- **nitpick (non-blocking):** The full replacement text of the prompt and the text of the skill `openspec-update-change` are embedded as quoted strings inside list items. The normative wording is hard to tell apart from the commentary around it, while the replacements of the same skill just below use a clear table (current text / new text).
  Scope: `design.md:78-98 (D1, Instructions)`, reviewer structural.
  Recommendation: Move each literal text to its own block (blockquote or `text` fence) under its bullet, or extend the table of current and new texts to these files.

- **nitpick (non-blocking):** This prose line runs well past the width of about 120 characters at which the other paragraphs of the document are wrapped.
  Scope: `design.md:69 (D1)`, reviewer structural.
  Recommendation: Rewrap the paragraph of lines 69-71 at the same width as the rest of the file.

- **nitpick (non-blocking):** The comparison uses the wrong unit. proposal.md:8-11 says that one workflow run makes 3 attempts today, so "one run, against three" overstates the saving and mixes the terms run and attempt.
  Scope: `design.md:295-296`, reviewer style.
  Recommendation: Write "The cost is one agent step, against three attempts in the same run today."

- **nitpick (non-blocking):** "Run" alone means a Susan run here and in the scenario titles "A missing decision in a run" and "A branch behind main in a run". Elsewhere it means any execution of a workflow ("a run from the root", "the file of an earlier run"). "Run mode" is a third term for the same condition.
  Scope: `design.md:173-174; specs/change-drafting/spec.md:27; specs/proposal-branch/spec.md:84`, reviewer style.
  Recommendation: Write "Susan run" wherever NEXUS_AGENT_RUN_ID is meant, scenario titles included, and keep "run" for any execution of a workflow. Introduce "run mode" once as the name of the test in flow.sh, or drop it.

- **nitpick (non-blocking):** "Today's text" and "the checks of today" depend on the reading date and do not give the text. After the merge, "today" describes the new behaviour.
  Scope: `design.md:189-197`, reviewer style.
  Recommendation: Quote the two existing messages of setup.sh in the table, or write "the message of 0.14.1, unchanged". Replace "the checks of today apply" with "the existing checks apply".

- **nitpick (non-blocking):** The claim is absolute and contradicts the list that follows: `init` still removes `review.md`, `round`, and the `.json` and `.err` files of each reviewer.
  Scope: `design.md:258-259`, reviewer style.
  Recommendation: Write "removing by name keeps every file that the review does not write".

- **nitpick (non-blocking):** The reason for leaving `flow-accept` out appears almost word for word in D2 and in the alternatives table, and in part again in the risks. The repetition adds no information.
  Scope: `design.md:120-122, 282, 298-299`, reviewer style.
  Recommendation: Keep the full reason in D2. In the table, write "See D2", and remove the last sentence of the risk at lines 298-299 or reduce it to a reference.

- **nitpick (non-blocking):** "The order of the checks matters" is filler: the clause after the colon states the constraint.
  Scope: `design.md:151`, reviewer style.
  Recommendation: Write "The check on the other uncommitted files comes first, so that `init` stops before it commits anything."

- **nitpick (non-blocking):** "Waits for nobody" is idiomatic and does not say what the requirement covers: the skill asks for no selection and no confirmation inside `flow-update`.
  Scope: `specs/change-drafting/spec.md:42`, reviewer style.
  Recommendation: Rename the requirement "The update procedure asks for no confirmation inside flow-update".

- **nitpick (non-blocking):** The design gives the exact replacement text for prompts/flow-agent.md and the five sentences of openspec-update-change, but not for the job line of openspec-writer: it only says that the line 'points to this file'. That line currently tells the agent to stop and say what is missing, which is the behaviour the change removes. Slice 1.2.1 checks that the old sentence is gone from the prompt only. An implementer can keep the old line, add the file name elsewhere in the skill and pass the test, although the spec says that no skill asks to stop on these cases without writing the file.
  Scope: `tasks.md:14-15 (task 1.2, slice 1.2.1), skills/openspec-writer/SKILL.md:15`, reviewer implementation-readiness.
  Recommendation: Give the new text of the job line in design D1, and add to slice 1.2.1 that skills/openspec-writer/SKILL.md no longer holds 'stop and say what is missing instead of guessing'.

- **nitpick (non-blocking):** Task 2.3 updates the statement that the two review files stay uncommitted in the section 'Review a change with EGM' only. The section 'Run the workflows in a Susan run' repeats the same statement about a local run. Once flow.sh init commits these files before an update, that second passage is incomplete, and the 'Verified by' command of the task does not detect it.
  Scope: `tasks.md:24 (task 2.3)`, reviewer implementation-readiness.
  Recommendation: Name both passages in task 2.3, or replace the second one with a link to the section 'Review a change with EGM'.

- **nitpick (non-blocking):** The drafting skills describe the rules of the existing gates manual, levels and premerge, so that the agent writes a tasks.md that passes them. The plan adds the gate boxes to the script, the workflow and the README, but to no instruction of the drafting agent. The agent learns the rule, a cited box between backticks included, only from a failed gate, which costs a fix attempt. The plan does not say whether this omission is intended.
  Scope: `tasks.md:34-36 (tasks 4.1 and 4.2), skills/openspec-propose/SKILL.md, skills/openspec-update-change/SKILL.md`, reviewer implementation-readiness.
  Recommendation: Add to task 4.1 one sentence on the boxes gate in the items on tasks of both skills, with an assertion in slice 4.1.1, or state in the design that the output of the gate is enough.

- **nitpick (non-blocking):** The scenario requires the instructions to name both files and to say that a new review keeps them. The planned assertion checks the two paths only. The other edits of design D5 to resolve.md, 'Write' in allowed-tools and 'edit no file of the change yourself', have no assertion either, so the slice can pass with these edits missing.
  Scope: `tasks.md:41 (slice 5.1.1), specs/egm-review/spec.md, scenario 'The instructions of the command'`, reviewer implementation-readiness.
  Recommendation: Add to slice 5.1.1 that step 4 says a new review keeps both files and holds 'edit no file of the change yourself', and that the allowed-tools line of resolve.md holds 'Write'.

- **nitpick (non-blocking):** The README says twice that the two review files stay uncommitted until the next commit of the flow: in "Review a change with EGM" and in "Run the workflows in a Susan run". Task 2.3 updates the first passage only. The second one stays without the commit that `init` now makes before it merges the base branch.
  Scope: `tasks.md:24 (task 2.3); README.md:381-382 and 464-465`, reviewer codebase-details.
  Recommendation: In task 2.3, also name the paragraph on `egm-review.json` in "Run the workflows in a Susan run", and either add the commit of `init` there or replace the sentence with a link to "Review a change with EGM".

- **nitpick (non-blocking):** The section "Drive the workflows from Claude Code" describes what the session-start check and `/flow:setup` verify, and says only that the pack is installed. Task 3.2 documents `pack: global` in "Install" and "Configure your project", and leaves this description as it is. A reader of this section does not learn that a pack installed outside the project is reported unless `.awf/commands.yaml` has `pack: global`.
  Scope: `tasks.md:30 (task 3.2); README.md:513-520`, reviewer codebase-details.
  Recommendation: Add this paragraph to task 3.2: the check requires the pack in the project, or a global pack when `.awf/commands.yaml` has the line `pack: global`, with a link to "Install".

## Leads
