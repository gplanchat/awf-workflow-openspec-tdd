# Design

## Context

See `proposal.md`, Why, for the five defects. The current state that shapes the approach:

- `flow-propose` and `flow-update` share one shape: `init`, `agent`, `agent_check` (fingerprint of the waiver registry,
  open criteria), then `gate_loop`. Only a crash of the agent reaches `report_agent`, whose message is fixed.
- `prompts/flow-agent.md` also serves `flow-sync`. `skills/openspec-writer/SKILL.md` and `prompts/flow-fix.md` forbid
  writing in `.awf/status/`.
- The state `init` of the workflows returns 0 without calling `flow.sh init` when the current branch is already
  `docs/propose-<change>`. Started from the root, a workflow calls `flow.sh init`, then stops in `worktree_ready` and
  asks to run again inside the worktree.
- A local `flow-review` leaves `egm-review.json` and `egm-review.md` uncommitted in the worktree until the next commit of
  the flow.
- awf shows no step output by default: only the message of the final state reaches the user.
- `setup.sh check` reads the version that `awf workflow list` gives, for a project pack as for a global one.
- `count`, `count_downgraded`, `record` and `op_findings` of `egm-review.sh` read `.awf/status/egm/*.json`.
- `egm-resolve`, a skill of the EGM plugin, saves `goldfish_review_report.md` in the working directory by default.

## Goals / Non-Goals

**Goals:**

- Each computation is a subcommand of a script, testable without awf nor agent.
- No new exit code, report field or workflow input.

**Non-Goals:**

- No missing-decision report from the fix agent: it corrects the form of a change that the drafting agent could write.
  `prompts/flow-fix.md` does not change.
- No update of the branch when the workflow starts inside the worktree. A draft in progress is often uncommitted there,
  and `/flow:resolve` starts there right after a review. The README says to start from the root to get the latest `main`.
- No parsing of the missing-decision file: the workflow prints it.

## Decisions

### D1. The missing-decision report

The file is `.awf/status/missing-decision.md`, with two lines:

```text
Decision: <the decision that is missing, or the two that contradict each other, with where each one is written>
Question: <the question to ask, with the possible answers>
```

`flow.sh decision` reads it. When the file is missing or holds only white space, it exits with 0 and prints nothing.
Otherwise it exits with 3 and prints on stderr:

> The drafting stopped, because a decision is missing:
> \<content of the file\>
> Answer the question in the request, then run the workflow again in this folder.

In a Susan run (`run_mode`, `NEXUS_AGENT_RUN_ID` set), the clone is discarded at the end and nobody can run again in it:
the exit code and the first two parts are the same, and the last line reads "Answer the question in the request of a new
run: this clone is discarded at the end of the run." The states and the report do not change either: the workflow stops
after the attempt, with the phase `agent`. The file and the report disappear with the clone, so the message of the run is
the only place where the decision and the question remain. Nothing is committed, and the run pushes the branch as it was
before the agent.

In `flow-propose.yaml` (version 1.2.0) and `flow-update.yaml` (version 1.3.0):

- `init` adds `.awf/status/missing-decision.md` to its `rm -f`, before the test on the branch.
- `agent_check` goes to the new state `decision` on success. The check of the waiver registry thus stays first.
- `decision` runs `flow.sh decision`; it goes to `gate_loop` on success and to `report_decision` on failure.
- `report_decision` runs `flow.sh report <command> <change> agent 0 failed`, with
  `on_failure: {message: "{{.states.decision.Stderr}}", status: 3}`, like `report_merge` of `flow-accept`.

Outside a Susan run, "run again in this folder" matters for `flow-propose`: when the agent had already created `openspec/changes/<change>/`, a
run from the root exits with "already exists", and a run inside the worktree goes on. What the agent wrote before the
report stays in the worktree, uncommitted.

`flow-resolve.yaml` (version 1.0.1) hides the message of `flow-update`, and a path to the file is of no use in a
discarded clone. The command of its state `update_failed` becomes `bash {{.awf.scripts_dir}}/flow.sh decision; exit 1`,
and its message "flow-update failed: see .awf/status/flow-update.json.\n{{.states.update_failed.Stderr}}". The `init` of
`flow-update` removes the file of an earlier run, so a failure for another reason adds nothing to the message.

Instructions, with the same rule in the four files:

- `prompts/flow-agent.md`: this paragraph replaces the sentence "If the request is empty or contradicts the existing
  change, stop and say what is missing instead of guessing.", which makes the agent stop without the file: "When you
  propose or update a change and a decision is missing (the request is empty, contradicts the existing change or a
  decision already taken, or leaves open a structuring choice that nobody made), write
  `.awf/status/missing-decision.md` before you create or change any artifact, then stop. Its first line starts with
  `Decision:` and names the missing decision, its second line starts with `Question:` and gives the question to ask. The
  workflow stops there and shows both lines. Do not write this file for a choice that the repository or the request
  settles, or that you can make and record in `design.md`. When you sync a change, do not write this file: stop and say
  what is missing."
- `skills/openspec-writer/SKILL.md`: the job line on an ambiguous input points to this file, and the constraint on
  `.awf/status/` gets the exception "except `missing-decision.md`, during the drafting step and never when fixing a
  gate".
- `skills/openspec-propose/SKILL.md` and `skills/openspec-update-change/SKILL.md`: an item "Missing decision" with the
  same rule and the same exception. In `openspec-propose`, it says to write the file before `openspec new change`, and
  that in the workflow, where nobody answers, writing the file replaces asking the user in the steps of the procedure.
  In `openspec-update-change`, it says: "Inside `flow-update`, nobody answers. The workflow gives the name of the change,
  and the request is the confirmation of the edits it settles: write them without waiting. For a missing decision, writing
  the file replaces asking the user. A request that changes the intent of the change contradicts the existing change:
  write the file instead of recommending a fresh start."

`skills/openspec-update-change/SKILL.md` also limits to a use outside the workflow the instructions that wait for a user:

| Current text | New text |
|---|---|
| "If vague or ambiguous you MUST prompt for available changes." | "Outside `flow-update`, if vague or ambiguous you MUST prompt for available changes." |
| "and ask the user to select one" (step 1) | "and, outside `flow-update`, ask the user to select one" |
| "Write only after the user confirms." (step 5) | "Outside `flow-update`, write only after the user confirms." |
| "Confirm every edit with the user before writing." | "Outside `flow-update`, confirm every edit with the user before writing." |
| "If the request changes the change's *intent* rather than refining it, recommend starting fresh" | "Outside `flow-update`, if the request changes the change's *intent* rather than refining it, recommend starting fresh" |

`claude-plugin/commands/propose.md` and `update.md`, item `agent` of step 5: when `.awf/status/missing-decision.md`
exists where the workflow ran, quote it, ask the user its question, and give the command to run again in that folder with
the answer added to the request. `resolve.md`, step 5: quote the file when the phase is `agent`.

### D2. The update of the proposal branch

`flow-propose`, `flow-update`, `flow-resolve`, `flow-sync` and `flow-archive` update the branch when they open it. They
call `flow.sh init` with `propose`, `update`, `sync` or `archive`; `flow-resolve` calls `init update`, so `init` gains no
argument.

`flow-accept` also calls `init`, with `accept`, and keeps its current behaviour: `init` returns before the update and its
checks, and `flow-accept.yaml` does not change. `flow.sh merge` already merges the branch into the base branch and stops
on a conflict. An update there would move `HEAD` after `/flow:accept` compared it with the reviewed commit.

`flow.sh` gains `update_branch <tree> <change>`, called by `init` for the other commands, outside run mode, after the
worktree is reused or created:

```bash
update_branch() { # update_branch <tree> <change>: brings the base branch into docs/propose-<change>
  local tree=$1 change=$2 branch=docs/propose-$2 base=${BASE_BRANCH:-main} current files typed
  local json=openspec/changes/$2/egm-review.json md=openspec/changes/$2/egm-review.md
  current=$(git -C "$tree" branch --show-current)
  [[ $current == "$branch" ]] || die 2 "The worktree $tree is on ${current:-a detached HEAD}, not on $branch." "..."
  git rev-parse -q --verify "$base^{commit}" >/dev/null || die 2 "The base branch $base does not exist." "..."
  git merge-base --is-ancestor "$base" "$branch" && return
  [[ -z $(git -C "$tree" status --porcelain --untracked-files=all -- . ":(exclude)$json" ":(exclude)$md") ]] || die 2 "..."
  mapfile -t files < <(git -C "$tree" status --porcelain --untracked-files=all -- "$json" "$md" | cut -c4-)
  if ((${#files[@]} > 0)); then
    typed=$(bash "$(dirname "$0")/openspec-tasks.sh" branch "$change") || exit 2
    git -C "$tree" add -A -- "${files[@]}" >&2 &&
      git -C "$tree" commit -q -m "docs(${typed#*/}): record the EGM review of change $change" -- "${files[@]}" >&2 || die 2 "..."
  fi
  if ! git -C "$tree" merge -q --ff --no-edit "$base" >&2; then
    files=$(git -C "$tree" diff --name-only --diff-filter=U)
    git -C "$tree" merge --abort 2>/dev/null
    die 2 "..."
  fi
  echo "Branch $branch brought up to date with $base."
}
```

The order of the checks matters: the files other than those of the review stop `init` before it commits anything. The
commit of the review files has the message that `egm-review.sh` gives it in a Susan run. It is a commit of the branch, so
the update that follows it is a merge commit, never a fast-forward.

`git merge --ff` moves the branch when it has no commit of its own and creates a merge commit otherwise, whatever the
`merge.ff` setting of the user. The messages on stderr:

| Case | Message |
|---|---|
| Another branch | "The worktree `<tree>` is on `<current>`, not on `<branch>`." "Switch it back: git -C `<tree>` switch `<branch>`, then run again." |
| No base branch | "The base branch `<base>` does not exist." "Create it, or set BASE_BRANCH to the main branch of the repository." |
| Uncommitted files other than `egm-review.json` and `egm-review.md` | "The branch `<branch>` is behind `<base>`, and its worktree `<tree>` has uncommitted changes: it is left as it is." "Commit or remove them (git -C `<tree>` status lists them), then run again." |
| Failed commit of the review | "The commit of the EGM review in `<tree>` failed, so `<base>` is not merged into `<branch>`: see the git message above." "Commit openspec/changes/`<change>`/egm-review.json and egm-review.md there, then run again." |
| Failed merge | "The merge of `<base>` into `<branch>` failed and was aborted: the branch is as it was before the merge." "Files in conflict: `<files>`" (left out when there is none, for example when a hook stops the merge; the output of git is above) "Merge by hand: cd `<tree>` && git merge `<base>`, resolve and commit, then run again." |

The uncommitted files count only when there is something to bring in: on a branch up to date, `init` commits nothing and
does not stop. The commit of a review stays when the merge then fails, and the next run finds it done.

After `update_branch`, for `update`, `sync` and `archive`, `init` exits with 2 when `$tree/openspec/changes/<change>` is
missing: "The change `<change>` is no longer in openspec/changes of `<tree>`: it is archived or removed there, or it is
not committed on `<base>`." The existing checks of `init` stay before it, so that a rejected input moves no branch.

Run mode returns before `update_branch`. A run has nobody to resolve a conflict, and it pushes the branch it ends on: an
update would add merge commits to a branch under review.

The five workflows that update the branch give the reason of a stop: `flow-propose`, `flow-update`, `flow-sync` and
`flow-archive` append `\n{{.states.init.Stderr}}` to the message of `report_input`; `flow-resolve`, which has no such
state, appends it to the `on_failure` message of its state `init`. `flow-sync` becomes 1.3.1 and `flow-archive` 1.1.1.

### D3. The global pack

The option is the line `pack: global` of `.awf/commands.yaml`, the versioned file where a project already replaces the
defaults of the pack. `setup.sh` reads it in the main worktree:

```bash
grep -Eq "^pack:[[:space:]]*[\"']?global[\"']?[[:space:]]*(#.*)?$" "$ROOT/.awf/commands.yaml" 2>/dev/null
```

The option applies when `$ROOT/.awf/workflow-packs/openspec-tdd` does not exist. With a copy in the project, the checks
of today apply, with their fixes in the project.

| State | Line of the check |
|---|---|
| Option, no pack | today's text, `Fix: awf workflow install <repo>@<version> --global` |
| Option, older global pack | today's text, `Fix: awf workflow install <repo>@<version> --global --force` |
| Option, current or newer global pack | none |
| No option, global pack only | "the openspec-tdd pack is installed outside the project only, where an agent confined to the project cannot read it (a project that uses the global pack says so with the line pack: global in .awf/commands.yaml). Fix: awf workflow install `<repo>`@`<version>`" |

`commands.sh` reads one operation at a time by its name, and no operation is called `pack`: the line changes nothing
there. The header of `scripts/commands.sh` and `examples/commands.yaml` describe it.

`claude-plugin/commands/setup.md`:

- Step 2: for the line on a pack outside the project only, ask first whether to install the pack in the project or to
  keep the global one. To keep it, write `pack: global` in `.awf/commands.yaml` once the user approves, and skip the
  `Fix:`.
- Step 3: with `pack: global`, the reference material and `{pack_scripts}` are in
  `${XDG_DATA_HOME:-$HOME/.local/share}/awf/workflow-packs/openspec-tdd/`. When the session cannot read that folder, read
  the examples from the repository of the pack on GitHub.
- The guardrail on written files adds that line of `.awf/commands.yaml`.

### D4. The gate `boxes`

`openspec-tasks.sh check-boxes <change>` counts the boxes of each line of `tasks.md` outside inline code, and collects the
numbers of the lines that hold more boxes than the parsers read there: one on a line that matches `TASK_LINE`,
`SLICE_LINE` or, in the Definition of Done section, `CRITERION_LINE`, none on any other line.

```ts
const INLINE_CODE = /(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/g;
const BOX = /- \[[ x]\]/g;
export function unreadBoxes(content: string): number[] {
  let inDod = false;
  return content.split('\n').flatMap((line, index) => {
    if (line.startsWith('## ')) inDod = DOD_HEADING.test(line);
    const boxes = line.replace(INLINE_CODE, '`').match(BOX)?.length ?? 0;
    const read = TASK_LINE.test(line) || SLICE_LINE.test(line) || (inDod && CRITERION_LINE.test(line));
    return boxes > (read ? 1 : 0) ? [index + 1] : [];
  });
}
```

The gate uses the patterns of the parsers, so that both change together. Matching a pattern is not enough: a task line
that holds a second box after its text matches `TASK_LINE`, and the count reports it. The function goes after the three
patterns in the file. `criteria` reads a criterion in the Definition of Done section only, and the gate does the same.
Inline code is left out because tasks cite boxes, as those of this change do. A fenced block has no exception, like in
the parser of the tasks.

With at least one line, the command throws `UnreadBoxes`, a subclass of `OpenspecTasksError` with the properties
`change` and `lines: readonly number[]`. The handler prints the message, then ` Change: <change>, lines: 12 14.`, and
exits with 30:

```text
tasks.md holds a box that the tools do not read. Write one box per line, in one of these forms:
  task, at the start of the line: "- [ ] <n>.<n> text"
  slice, after exactly two spaces: "  - [ ] <n>.<n>.<n> [<language>] text"
  criterion, at the start of the line, in the Definition of Done section: "- [ ] D<n> text"
Put a box that the text only cites between backticks.
```

Otherwise it prints "The tools read every box of tasks.md." and exits with 0.

`flow.sh` gains the gate `boxes`, with the title "tasks.md of `<change>` holds a box that the tools do not read:", in its
header and in the list of the message "Unknown gate". `flow-gate.yaml` (version 1.5.0) gains the state `boxes` between
`dod` and `manual`, with the `propose|update` filter of `manual`.

### D5. The files of a review

`init` removes only the files that the review writes. The other option, another folder for `egm-resolve`, protects the
files only when the agent follows the instruction on the path; removing by name protects any file of the folder.

- `init` replaces `rm -rf "$status_dir"` with `mkdir -p`, then `rm -f` on `review.md`, `round`, and `<reviewer>.json` and
  `<reviewer>.err` for each name of `REVIEWERS`.
- A helper `answers` prints the path of each existing `<reviewer>.json`, in the order of `REVIEWERS`. `count` and
  `count_downgraded` read these files, `record` and `op_findings` test that `answers` prints something. Without this, a
  JSON file kept by `init` would enter the counts or pass for a review. The counts read
  `answers | xargs -r cat`: with no answer they are 0, as today, and `cat` does not wait on its standard input.

`claude-plugin/commands/resolve.md`, step 4: save the report of `egm-resolve` as
`.awf/status/egm/goldfish_review_report.md` and the approved fixes as `.awf/status/egm/approved-fixes.md`, in the folder
of step 2; a new review keeps both. At the root of the worktree, where `egm-resolve` writes by default, the report would
fail the gate `scope` of `flow-update`. The item "edit no file yourself" of step 4 becomes "edit no file of the change
yourself", the guardrails name these two files as the only ones the command writes, and `allowed-tools` gains `Write`.

## Alternatives considered

| Alternative | Why it is rejected |
|---|---|
| Detect that the agent wrote nothing, and stop | An agent that fails to write for another reason would stop the same way, and the message would name no decision. |
| A marker in the answer of the agent, read from its output | An answer that quotes the marker would stop the workflow; the file separates the report from the prose. |
| Commit the missing decision in the change | The change may not exist yet, and an open question would enter the history. |
| The `ask` operation of `scripts/commands.sh`, with which `flow-review` puts the question about its Blockers to a person, answered with `awf resume` | The answer to a structural decision usually changes the brief: it needs a new drafting run with a new request, not the rest of the stopped one. |
| Update the branch in `flow-accept` too | `flow.sh merge` already merges the branch into the base branch and stops on a conflict, and the update would move `HEAD` after `/flow:accept` compared it with the reviewed commit. |
| Have a local `flow-review` commit its two files | The commit would move `HEAD` right after each review, and `/flow:accept` would report a change without a review of its current version. |
| Delete then recreate a merged proposal branch | It deletes a branch and a worktree; the fast-forward gives the same result. |
| Rebase the proposal branch on the base branch | It rewrites commits that `egm-review.json` and `acceptance.yaml` cite. |
| Stash the uncommitted changes, merge, restore them | A conflict on restore leaves the worktree half changed. |
| An environment variable for the global pack | Each member of the team and each session has to set it; a versioned file states it once for the project. |
| The key in `.awf/languages.yaml` | Each key of the first level is a language there. |
| Accept any global pack without an option | An agent confined to the project cannot read it, which the check exists to report. |
| Make the parser read a box anywhere on a line | A citation of a box in a sentence would become a task. |
| Extend the gate `dod` to the boxes | `dod` also runs for `sync`, `archive` and `accept`: changes already accepted would stop. |

## Risks / Trade-offs

- [The agent reports a decision that it could have made] → The instructions exclude the choices that the repository or the
  request settles. The cost is one run, against three today.
- [The agent stops without writing the file] → The workflow behaves as today: gates, then two more attempts.
- [`main` moves between a local review and the next workflow] → `init` commits the two files of the review, then updates
  the branch. `flow-accept` updates nothing: `flow.sh merge` brings the two branches together, or stops on a conflict.
- [The update moves `HEAD` after a review] → Before the acceptance, only `flow-update` and `flow-resolve`, started from the
  root to revise the change, move it: `/flow:update` and `/flow:resolve` review it again afterwards. The diff of round 2 is
  limited to the files of the change, so the commits of `main` stay out of it.
- [The merge fails after the commit of the review] → The branch keeps that commit, which holds the two files only. The
  recorded review is not lost, and the message gives the merge to do by hand. An acceptance started at that point reports
  a change without a review of its current version, since `HEAD` moved, and goes on.
- [A Susan run stops on a missing decision and its clone is discarded] → The message of the run holds the decision and the
  question, through `flow-resolve` too.
- [A change drafted before the gate `boxes` holds a box in another form] → Its next revision fails with the line numbers
  and the expected forms. `sync`, `archive` and `accept` do not run the gate, and a waiver of `boxes` lets it pass.
- [A box written `- [X]` or `* [ ]`] → The gate does not report it: it looks for `- [ ]` and `- [x]` only.
- [Local `main` is itself behind the remote] → The update reads the local branch, as the creation of the worktree does.
- [A box between two unrelated backticks of the same line] → It counts as inline code, and the gate misses it. The review
  still reads the line.
- [`pack: global` in a project whose agents are confined to it] → The agents cannot read the skills of the pack outside a
  workflow. The README states it next to the option.
- [Security] → The text of `missing-decision.md` is printed, never executed. The check of the waiver registry runs before
  it is read. The new git commands take names already checked in kebab-case.
- [Scale] → One `merge-base` per `init`, one read of `tasks.md` per gate.

## Migration Plan

No migration for the projects. After the merge and the release, install the pack 0.14.2 and update the plugin flow. A
project that keeps the pack global adds `pack: global` to `.awf/commands.yaml`. Rollback is the previous release: 0.14.1
ignores that line.

## Test strategy

The tests are `node:test` suites that run the scripts in temporary folders. All are **functional**: they prove a use case
of a script from its command line, and the registry of this repository classifies every `scripts/*.test.mts` at that
level. Those that run awf use a fake `claude` command and are skipped without awf, like the existing ones.

`flow.sh init` creates commits, so the environment of every run of `scripts/flow.test.mts` (`ATTENDED`, which the runs of
`flow.sh` and of awf share) sets `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME` and `GIT_COMMITTER_EMAIL`:
the tests pass on a machine without a git identity.

| Scenario | Level | Why |
|---|---|---|
| The agent reports a missing decision; No missing decision; The file of an earlier run | functional | `awf run` with a fake `claude`, since the outcome depends on the states of the workflow; `flow.sh decision` alone for the empty file. |
| A missing decision in a run | functional | The same `awf run` with `NEXUS_AGENT_RUN_ID`; `flow.sh decision` alone for the last line of the message. |
| A missing decision through flow-resolve | functional | `awf run flow-resolve` with the stub of `flow-update` of `scripts/flow-resolve.test.mts`, since only the output of awf shows the message. |
| The agent also changes the waiver registry | functional | The order of the states, read as text: `agent_check` before `decision`. |
| The instructions of the drafting agent; The procedure of an update without a user; The instructions of the command | functional | The text of the prompt, the skills and the command. |
| A box in the middle of a line; A checked box after a sentence; A box without a number; A slice with another indentation; A criterion outside the Definition of Done; Tasks, slices and criteria at their place; A box cited in inline code; A box after inline code | functional | `flow.sh gate boxes` in a temporary repository. |
| Drafting with an unread box; Another command on an unread box | functional | The state `boxes` of `flow-gate.yaml`, read as text like the one of `premerge`. |
| A branch already merged; A branch with its own commits; A branch without a worktree; A branch up to date; An acceptance behind the base branch; A review before the base branch moved; The same line changed on both sides; A conflict after the commit of a review | functional | `flow.sh init` with the real git, which decides between fast-forward, merge and conflict. |
| Uncommitted changes behind the base branch; Uncommitted changes on a branch up to date; A change archived on the base branch; A worktree on another branch; A missing base branch; A branch behind main in a run | functional | Same. |
| A conflict in the default output of awf | functional | `awf run`, since only its output shows what the user reads. |
| A current global pack; Another value of the key; An older global pack; No pack at all; A global pack without the option | functional | `setup.sh check` with the fake `awf` of the suite. |
| The files of a resolution; Another JSON file during a review; Another JSON file without a review; A new run on a waiting round | functional | `egm-review.sh` in a temporary project. |
