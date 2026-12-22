# EGM review of fix-flow-friction

Blockers: 0, Majors: 9, Nits: 22.

## Blocker

## Major

- **issue (non-blocking):** The mitigation of this risk does not hold. `claude-plugin/commands/accept.md` compares the reviewed commit with HEAD in step 1, before step 2 starts the workflow whose `init` moves HEAD, so the message the design relies on does not appear in that run. The update also brings nothing that acceptance needs: `flow.sh merge` already merges the branch into the base branch and stops on a conflict. The stated problem concerns drafting on an old base and running sync and archive after the acceptance, not `accept` itself.
  Scope: `design.md D2 and Risks (lines 236-239); claude-plugin/commands/accept.md steps 1 to 3; scripts/flow.sh init`, reviewer zoom-out.
  Recommendation: Leave `accept` out of `update_branch`, and state in the proposal-branch spec that the update applies to propose, update, sync and archive. If `accept` must keep the update, change `accept.md` so that the review check runs after `init`, and add a scenario for a base branch that moved after the review.

- **issue (non-blocking):** The normal output of the pack's own local review blocks the new update as soon as `main` moves. The change was written to remove manual steps, and it adds one on the usual path from review to acceptance or update. The design limits the stop to a branch that is behind, but a base branch that moves between the review and the next command is the case this change targets.
  Scope: `design.md D2 (lines 123-124) and Risks (lines 236-237); specs/proposal-branch/spec.md, requirement "An uncommitted worktree is not updated"`, reviewer zoom-out.
  Recommendation: Solve it at the source of the uncommitted files. Either leave `accept` out of the update and let the dirty check ignore the two review files of the change when the base branch does not touch them, or have the local review commit them alone as the Susan run already does. Add a scenario with uncommitted review files and a base branch that moved.

- **issue (non-blocking):** The goal covers every box that the tools would miss, but the design detects a single form, a box after other text. The parsers in `scripts/openspec-tasks.mts` need `- [ ] <n>.<n> ` at column 0 for a task, two spaces and `<n>.<n>.<n>` for a slice, and `D<n>` for a criterion. A box that opens its line with a missing number or another indentation stays invisible to them. The gate treats the reported symptom rather than the mismatch between what an author writes and what the parsers read.
  Scope: `proposal.md:31; design.md D4; specs/change-drafting/spec.md, requirement "A box after other text fails the boxes gate"`, reviewer zoom-out.
  Recommendation: Define the gate from the existing patterns: outside inline code, report each line that holds a box and matches none of `TASK_LINE`, `SLICE_LINE` and `CRITERION_LINE`. This reuses the parser rules and covers the reported case. Otherwise, narrow the goal to a box written after other text.

- **issue (non-blocking):** D1 describes how to go on after a missing decision only for a local worktree. `flow-propose` and `flow-update` also run in a Susan run (`NEXUS_AGENT_RUN_ID` set), where the README describes a fresh clone that is discarded at the end. D2 covers run mode explicitly, but D1 and its requirement never mention it. A reader cannot tell what the message should say there, or what happens to artifacts the agent wrote before the report.
  Scope: `design.md:38-64 (D1), specs/change-drafting/spec.md:5-22`, reviewer comprehension.
  Recommendation: State the behaviour of the missing-decision report in a Susan run. For example, the message could ask to start a new run with the answer in the request, without "in this folder". Add a scenario for it, or list the case as a non-goal with its reason.

- **issue (non-blocking):** The mitigation does not hold in the order the command runs. accept.md compares the `commit` of flow-review.json with the HEAD of the worktree in step 1, before step 2 starts flow-accept, whose init now moves that HEAD. A merge made by init is therefore never seen by the check of the same run. The other path, committing the review files as the new message asks, invalidates a review whose change did not move. claude-plugin/commands/accept.md is not in the list of files the change touches.
  Scope: `design.md:236-239 (D2 risks), claude-plugin/commands/accept.md steps 1 and 2`, reviewer design.
  Recommendation: Add accept.md to the change. Either repeat the review check after the worktree_ready stop and before the second run, or compare the files of the change between the reviewed commit and HEAD (git diff on proposal.md, design.md, specs/ and tasks.md) instead of comparing commits, so that a merge of main or a commit of egm-review.* alone keeps the review valid. Correct the risk line and add a scenario.

- **issue (non-blocking):** The design does not cover the missing decision in a Susan run, although both workflows support that mode and D2 treats it explicitly. It also omits the closest alternative: the pack already has the `ask` operation of scripts/commands.sh, which puts a question to a person for a run that stops in a waiting state and is answered with `awf resume`, and flow-review uses it for its Blockers. The table of alternatives neither mentions nor rejects it, which the alternatives rule of the standard requires.
  Scope: `design.md D1 and Alternatives considered; flow-propose and flow-update in a Susan run`, reviewer design.
  Recommendation: Add `commands.sh ask` with `awf resume` to the alternatives, with the reason for rejecting it (for example a free-text answer, where ask takes a closed list of options), or use it. State what happens in a Susan run, either as a non-goal or with a message suited to a discarded clone, and add the scenario.

- **issue (non-blocking):** The goal is wider than the gate. scripts/openspec-tasks.mts reads a task only with `/^- \[( |x)\] (\d+\.\d+) /` and a slice only with exactly two spaces, so a box with another indentation is missed as silently as the box of defect 4. The gate detects only a box after other text, and the design does not record this limit among its risks. The scenario "Tasks and slices at their place" says "after spaces only for a slice" without giving the number of spaces.
  Scope: `proposal.md:31, design.md D4, specs/change-drafting/spec.md:31-44`, reviewer design.
  Recommendation: Either report also each box whose indentation is neither zero nor two spaces, with a scenario for it, or narrow the goal to a box after other text and list the wrong indentation as a known limit in Risks. In both cases, state the two-space indentation in the scenario.

- **issue (non-blocking):** The Purpose lists five workflows and omits `flow-resolve`. The last requirement of the same file names six workflows, `flow-resolve` included, and design.md D2 says that six workflows call `flow.sh init`. A reader of the Purpose concludes that the capability does not cover `flow-resolve`.
  Scope: `specs/proposal-branch/spec.md:5-6 (Purpose)`, reviewer structural.
  Recommendation: Add `flow-resolve` to the list in the Purpose, so that it matches the requirement "A workflow stopped by init gives the reason" and design.md D2.

- **issue (non-blocking):** The plan says that writing the file replaces asking the user only for openspec-propose. The procedure of openspec-update-change also relies on a user who answers: "If vague or ambiguous you MUST prompt for available changes", "Write only after the user confirms", "Confirm every edit with the user before writing", and "recommend starting fresh" when the intent changes. flow-update loads this skill in a session where nobody answers. The spec scenario "The instructions of the drafting agent" requires that no skill asks to stop on these cases without writing the file. Neither the task nor its test covers these instructions, so the implementer has to decide whether to change them.
  Scope: `tasks.md:14-15 (task 1.2), skills/openspec-update-change/SKILL.md`, reviewer codebase-details.
  Recommendation: In design D1 and task 1.2, extend the sentence to skills/openspec-update-change/SKILL.md: in the workflow, where nobody answers, no confirmation is awaited, and writing the file replaces asking the user or recommending a fresh start. Make test 1.2.1 check `replaces asking the user` in both skills.

## Nit

- **nitpick (non-blocking):** The same rule is copied into the prompt and three skills, although the drafting agent always receives the prompt, `openspec-writer` and one procedure skill together. Each later change of the rule has four places to edit, and the spec makes the duplication a requirement.
  Scope: `design.md D1 (lines 69-85); tasks.md 1.2; specs/change-drafting/spec.md, requirement "The drafting instructions say how to report a missing decision"`, reviewer zoom-out.
  Recommendation: Write the full rule once, in `prompts/flow-agent.md`. In the skills, change only what contradicts it: the exception on `.awf/status/` in `openspec-writer`, and the steps of `openspec-propose` that ask the user. Reduce the spec to one source and no contradicting instruction.

- **nitpick (non-blocking):** No workflow, script or command described in the change reads `approved-fixes.md`: the approved fixes reach `flow-resolve` through its input `fixes`. The change still makes the file a requirement and extends `allowed-tools` with `Write`. Keeping the files that a review did not write is already covered by the first requirement of this delta.
  Scope: `specs/egm-review/spec.md:23-28; design.md D5 (lines 209-213); tasks.md 5.1`, reviewer zoom-out.
  Recommendation: Drop `approved-fixes.md` from the requirement and keep only the path of the `egm-resolve` report, which prevents a scope gate failure. If the list serves to resume an interrupted resolution, state that use and add the step that reads it.

- **nitpick (non-blocking):** The design holds the full body of a shell function, a grep expression and a TypeScript function with its regular expression. The decisions (fast-forward or merge, stop only when the branch is behind, inline code left out) are harder to find among local variables, and the code will exist twice once it is implemented.
  Scope: `design.md D2 (lines 96-111), D3 (lines 142-144), D4 (lines 174-179)`, reviewer zoom-out.
  Recommendation: Keep the decisions, the exit codes and the message tables, and replace the function bodies with one sentence each on the order of the checks and the git operation used.

- **nitpick (non-blocking):** The Purpose lists five workflows that open the proposal branch. The last requirement of the same file lists six, with `flow-resolve`, and design D2 says "Six workflows call `flow.sh init`". A new reader cannot tell from the Purpose whether `flow-resolve` also updates the branch.
  Scope: `specs/proposal-branch/spec.md:5-6 and 69-70`, reviewer comprehension.
  Recommendation: Add `flow-resolve` to the list of the Purpose.

- **nitpick (non-blocking):** "Susan run" is specific to this project. The change identifies it by its environment variable, but does not say what it is or link to the README section "Run the workflows in a Susan run", which defines it. The design then uses "run mode" for the same thing without saying that the two terms are equivalent.
  Scope: `proposal.md:39, design.md D2 ("run mode"), specs/proposal-branch/spec.md:62-63`, reviewer comprehension.
  Recommendation: At the first occurrence, add half a sentence (a fresh clone of the project, discarded at the end, like a CI job) and a link to the README section. In the design, write "Susan run" or say that "run mode" is its name in `flow.sh`.

- **nitpick (non-blocking):** The compatibility note gives one new stop of `init`: an outdated worktree with uncommitted changes. Design D2 and the spec add others for runs that used to go on: a conflict with the base branch, a worktree on another branch, and a change that is no longer in the worktree after the update. A reader who relies on this note underestimates what changes for existing users.
  Scope: `proposal.md:81-82 (Impact, Compatibility)`, reviewer comprehension.
  Recommendation: List every new stop with code 2 in the compatibility note, or refer to the requirements of `specs/proposal-branch/spec.md` that define them.

- **nitpick (non-blocking):** The two kept files name neither the change nor the round, and nothing removes them any more. When the worktree .worktrees/propose-<change> does not exist, /flow:resolve works at the root of the repository, where `.awf/status/egm/` is shared by every change: the approved fixes of one change stay next to the review of another. In one worktree, the fixes of round 1 stay next to the review of round 2 until a new resolution writes over them. The design does not say how a reader tells a current file from an old one.
  Scope: `specs/egm-review/spec.md:5-10 and 23-28, design.md D5`, reviewer design.
  Recommendation: Ask /flow:resolve to write the name of the change and the reviewed commit or round at the top of both files, and to replace both at the start of a resolution. Otherwise, record the limit in Risks.

- **nitpick (non-blocking):** The requirement holds two obligations, the text of the check and the question that `/flow:setup` asks, but its only scenario covers the first. The test strategy of design.md therefore has no row for the second.
  Scope: `specs/pack-setup/spec.md:32-37`, reviewer structural.
  Recommendation: Add a scenario on the instructions of `/flow:setup`, in the form of the scenario "The instructions of the command" of the egm-review delta, and list it in the test strategy table.

- **nitpick (non-blocking):** The rejected option for the review files appears only in the prose of D5. The section "Alternatives considered" has no row for this defect, so a reader who checks that section finds no alternative evaluated for it.
  Scope: `design.md:197-200 (D5) and design.md:215-229 (Alternatives considered)`, reviewer structural.
  Recommendation: Move the option "another folder for `egm-resolve`" and its reason for rejection to a row of the "Alternatives considered" table.

- **nitpick (non-blocking):** The message printed by `flow.sh decision` is a blockquote of three consecutive lines without hard breaks. Markdown renders them as one paragraph, which hides the line breaks of the message. The format of the file just above uses a `text` code block.
  Scope: `design.md:50-52 (D1)`, reviewer structural.
  Recommendation: Put the message in a fenced `text` block, like the format of `missing-decision.md`, and drop the escaped angle brackets.

- **nitpick (non-blocking):** The comparison uses the wrong unit. The proposal describes one workflow run with 3 attempts of the gates ("starts two more attempts", "3 attempts"), not three runs. Elsewhere in the change, 'run' means one execution of the workflow, so the claimed saving is inaccurate as written.
  Scope: `design.md:233-234, Risks / Trade-offs`, reviewer style.
  Recommendation: Write "The cost is one agent step, against three attempts in the current workflow."

- **nitpick (non-blocking):** The Purpose lists five workflows, while the last requirement of the same file lists six by adding `flow-resolve`, and design.md D2 says "Six workflows call `flow.sh init`". A reader cannot tell whether the omission is intended.
  Scope: `specs/proposal-branch/spec.md:5-6, Purpose`, reviewer style.
  Recommendation: Add `flow-resolve` to the list, or replace the list with "the workflows that call `flow.sh init`".

- **nitpick (non-blocking):** The sentence is broader than the behavior. The spec and design.md D2 say that uncommitted changes stop `init` only when the branch lacks commits of the base branch. Read alone, this line announces an unconditional stop, which the design explicitly rejects.
  Scope: `proposal.md:46-47, What Changes`, reviewer style.
  Recommendation: Write "When the branch is behind, it stops, changing nothing, on uncommitted changes or on a conflict."

- **nitpick (non-blocking):** "The request" refers to a source that the change neither contains nor links to. A new reader cannot verify this reason for the rejection.
  Scope: `design.md:224, Alternatives considered`, reviewer style.
  Recommendation: Cite the rule in the change instead: "the requirement 'An uncommitted worktree is not updated' excludes touching it", or keep only the first reason.

- **nitpick (non-blocking):** "Today's text" (two rows) and "the checks of today" are relative to the date of writing. They become ambiguous once the change is applied, and the table does not quote the text although it is meant to give the line of the check.
  Scope: `design.md:146-152, D3`, reviewer style.
  Recommendation: Quote the two existing messages in the table, or write "the message of `setup.sh` 0.14.1, unchanged". Replace "the checks of today" with "the existing checks".

- **nitpick (non-blocking):** "Stop a `tasks.md`" is imprecise: a workflow does not stop a file. The sentence also leaves the condition vague ("would miss") although the gate has an exact one.
  Scope: `proposal.md:31, Goals`, reviewer style.
  Recommendation: Write "`flow-propose` and `flow-update` fail when a line of `tasks.md` holds a box after other text, and give the line numbers."

- **nitpick (non-blocking):** The sentence states required behavior in the passive and without SHALL, while the sentence before it uses SHALL. The reader cannot tell whether it is normative or descriptive.
  Scope: `specs/change-drafting/spec.md:55`, reviewer style.
  Recommendation: Write "On failure, `flow-gate` SHALL write `boxes` to `.awf/status/flow-gate.failed`. A valid waiver of `boxes` SHALL let the change pass, like the waivers of the other gates."

- **nitpick (non-blocking):** Slice 2.1.1 asks for `user.name` and `user.email` set by `git config` in the repository, because `init` creates a merge commit. Slice 2.2.1 runs the same non-fast-forward merge through `awf run` and does not ask for it. The `git()` helper of `scripts/flow.test.mts` passes the identity with `-c` on its own calls only, and `ATTENDED` adds no `GIT_AUTHOR_*` or `GIT_COMMITTER_*` variable, so the merge run by `flow.sh` has no identity in a bare environment. This was read from the code and from the usual behaviour of git, not reproduced.
  Scope: `tasks.md:23 (slice 2.2.1)`, reviewer implementation-readiness.
  Recommendation: Extend the sentence of slice 2.1.1 to slice 2.2.1: the repository of the `awf run flow-update` test also gets `user.name` and `user.email` by `git config`.

- **nitpick (non-blocking):** The scenario requires the instructions to name both files and to say that a new review keeps them. The planned assertion checks the two paths only. Design D5 also changes `allowed-tools` (gains `Write`) and the item "edit no file yourself", and no assertion covers either.
  Scope: `tasks.md:41 (slice 5.1.1), specs/egm-review/spec.md, scenario "The instructions of the command"`, reviewer implementation-readiness.
  Recommendation: Add to slice 5.1.1: step 4 of `resolve.md` says that a new review keeps both files, it no longer holds "edit no file yourself", and the `allowed-tools` line holds `Write`.

- **nitpick (non-blocking):** Slice 2.1.1 sets user.name and user.email with git config because init creates a merge commit. Slice 2.2.1 does not mention it, although its run performs a real, non fast-forward merge too. The `git` helper of flow.test.mts passes the identity with `-c` only to its own calls, and flow.sh does not inherit it. On a machine without a git identity, git can stop the merge on the missing committer before it reports the conflict, so the output would not hold notes.md.
  Scope: `tasks.md:21-23 (slices 2.1.1 and 2.2.1)`, reviewer codebase-details.
  Recommendation: State in slice 2.2.1 that the repository also sets user.name and user.email with git config, for example through the existing helper projectWithAuthor() after checking that it sets both.

- **nitpick (non-blocking):** Task 2.2 treats report_input as the failure state of init alone. In flow-accept, the state `accept` also goes there, and in flow-archive, the state `open_boxes` does. For these failures init succeeded, so the appended {{.states.init.Stderr}} adds no reason, and the message still points to an output that awf hides by default. The plan does not mention this case.
  Scope: `tasks.md:22 (task 2.2), workflows/flow-accept.yaml, workflows/flow-archive.yaml`, reviewer codebase-details.
  Recommendation: Say in task 2.2 that the message stays without a reason for a failure of `accept` or `open_boxes`, or also append the Stderr of that state after checking how awf renders a state that did not run.

- **nitpick (non-blocking):** The plan changes seven workflow files (flow-propose, flow-update, flow-resolve, flow-sync, flow-archive, flow-accept, flow-gate). CONTRIBUTING.md asks to run `awf validate` on each changed workflow, and no task or criterion does. Several of the planned checks read the YAML as text, and the tests that run awf are skipped when it is not installed.
  Scope: `tasks.md:3-8 (Definition of Done), tasks 1.1, 2.2 and 4.1`, reviewer codebase-details.
  Recommendation: Add `awf validate` on the seven workflows to the Definition of Done or to the tasks that change them.

## Leads
