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

In `flow-propose.yaml` (version 1.2.0) and `flow-update.yaml` (version 1.3.0):

- `init` adds `.awf/status/missing-decision.md` to its `rm -f`, before the test on the branch.
- `agent_check` goes to the new state `decision` on success. The check of the waiver registry thus stays first.
- `decision` runs `flow.sh decision`; it goes to `gate_loop` on success and to `report_decision` on failure.
- `report_decision` runs `flow.sh report <command> <change> agent 0 failed`, with
  `on_failure: {message: "{{.states.decision.Stderr}}", status: 3}`, like `report_merge` of `flow-accept`.

"Run again in this folder" matters for `flow-propose`: when the agent had already created `openspec/changes/<change>/`, a
run from the root exits with "already exists", and a run inside the worktree goes on. What the agent wrote before the
report stays in the worktree, uncommitted.

`flow-resolve.yaml` (version 1.0.1) hides the message of `flow-update`. Its message in `update_failed` becomes:
"flow-update failed: see .awf/status/flow-update.json, and .awf/status/missing-decision.md when its phase is agent."

Instructions, with the same content in the four files:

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

`claude-plugin/commands/propose.md` and `update.md`, item `agent` of step 5: when `.awf/status/missing-decision.md`
exists where the workflow ran, quote it, ask the user its question, and give the command to run again in that folder with
the answer added to the request. `resolve.md`, step 5: quote the file when the phase is `agent`.

### D2. The update of the proposal branch

`flow.sh` gains `update_branch <tree> <branch>`, called by `init` outside run mode, after the worktree is reused or
created:

```bash
update_branch() { # update_branch <tree> <branch>: brings the base branch into the proposal branch
  local tree=$1 branch=$2 base=${BASE_BRANCH:-main} current files
  current=$(git -C "$tree" branch --show-current)
  [[ $current == "$branch" ]] || die 2 "The worktree $tree is on ${current:-a detached HEAD}, not on $branch." "..."
  git rev-parse -q --verify "$base^{commit}" >/dev/null || die 2 "The base branch $base does not exist." "..."
  git merge-base --is-ancestor "$base" "$branch" && return
  [[ -z $(git -C "$tree" status --porcelain --untracked-files=normal) ]] || die 2 "..."
  if ! git -C "$tree" merge -q --ff --no-edit "$base" >&2; then
    files=$(git -C "$tree" diff --name-only --diff-filter=U)
    git -C "$tree" merge --abort 2>/dev/null
    die 2 "..."
  fi
  echo "Branch $branch brought up to date with $base."
}
```

`git merge --ff` moves the branch when it has no commit of its own and creates a merge commit otherwise, whatever the
`merge.ff` setting of the user. The messages on stderr:

| Case | Message |
|---|---|
| Another branch | "The worktree `<tree>` is on `<current>`, not on `<branch>`." "Switch it back: git -C `<tree>` switch `<branch>`, then run again." |
| No base branch | "The base branch `<base>` does not exist." "Create it, or set BASE_BRANCH to the main branch of the repository." |
| Uncommitted changes | "The branch `<branch>` is behind `<base>`, and its worktree `<tree>` has uncommitted changes: it is left as it is." "Commit or remove them (git -C `<tree>` status lists them), then run again." |
| Failed merge | "The merge of `<base>` into `<branch>` failed and was aborted: the branch is unchanged." "Files in conflict: `<files>`" (left out when there is none, for example when a hook stops the merge; the output of git is above) "Merge by hand: cd `<tree>` && git merge `<base>`, resolve and commit, then run again." |

The uncommitted changes stop `init` only when there is something to bring in. An unconditional stop would block
`/flow:accept` and `/flow:update` after each local review.

After `update_branch`, for a command other than `propose`, `init` exits with 2 when `$tree/openspec/changes/<change>` is
missing: "The change `<change>` is no longer in openspec/changes of `<tree>`: it is archived or removed there, or it is
not committed on `<base>`." The existing checks of `init` stay before it, so that a rejected input moves no branch.

Run mode returns before `update_branch`. A run has nobody to resolve a conflict, and it pushes the branch it ends on: an
update would add merge commits to a branch under review.

Six workflows call `flow.sh init`. `flow-propose`, `flow-update`, `flow-sync`, `flow-archive` and `flow-accept` append
`\n{{.states.init.Stderr}}` to the message of `report_input`; `flow-resolve`, which has no such state, appends it to the
`on_failure` message of its state `init`. `flow-sync` becomes 1.3.1, `flow-archive` 1.1.1 and `flow-accept` 1.1.1.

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

`openspec-tasks.sh check-boxes <change>` reads each line of `tasks.md`, replaces its inline code with one backtick, and
collects the numbers of the lines that match `/\S.*- \[[ x]\]/`:

```ts
const INLINE_CODE = /(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/g;
export function misplacedBoxes(content: string): number[] {
  return content.split('\n').flatMap((line, index) => (/\S.*- \[[ x]\]/.test(line.replace(INLINE_CODE, '`')) ? [index + 1] : []));
}
```

The replacement is not empty, so that a box after inline code still follows other text. Inline code is left out because
tasks cite boxes, as those of this change do. A fenced block has no exception, like in the parser of the tasks.

With at least one line, the command throws `MisplacedBoxes`, a subclass of `OpenspecTasksError` with the properties
`change` and `lines: readonly number[]`. The handler prints the message, then ` Change: <change>, lines: 12 14.`, and
exits with 30:

> tasks.md holds a task box after other text on its line, where the tools do not read it. Put each box at the start of its
> own line, or between backticks when the text only cites it.

Otherwise it prints "Every box of tasks.md opens its line." and exits with 0.

`flow.sh` gains the gate `boxes`, with the title "A line of tasks.md of `<change>` holds a box after other text:", in its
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
| Delete then recreate a merged proposal branch | It deletes a branch and a worktree; the fast-forward gives the same result. |
| Rebase the proposal branch on the base branch | It rewrites commits that `egm-review.json` and `acceptance.yaml` cite. |
| Stash the uncommitted changes, merge, restore them | A conflict on restore leaves the worktree half changed; the request excludes touching it. |
| An environment variable for the global pack | Each member of the team and each session has to set it; a versioned file states it once for the project. |
| The key in `.awf/languages.yaml` | Each key of the first level is a language there. |
| Accept any global pack without an option | An agent confined to the project cannot read it, which the check exists to report. |
| Make the parser read a box anywhere on a line | A citation of a box in a sentence would become a task. |
| Extend the gate `dod` to the boxes | `dod` also runs for `sync`, `archive` and `accept`: changes already accepted would stop. |

## Risks / Trade-offs

- [The agent reports a decision that it could have made] → The instructions exclude the choices that the repository or the
  request settles. The cost is one run, against three today.
- [The agent stops without writing the file] → The workflow behaves as today: gates, then two more attempts.
- [`main` moves between a local review and `/flow:accept`] → `init` stops on the uncommitted `egm-review.*`; the message
  asks to commit them. A run started inside the worktree goes on without the update.
- [The update moves `HEAD` after a review] → `/flow:accept` says that the current version has no review, and goes on. The
  diff of round 2 is limited to the files of the change, so the commits of `main` stay out of it.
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

| Scenario | Level | Why |
|---|---|---|
| The agent reports a missing decision; No missing decision; The file of an earlier run | functional | `awf run` with a fake `claude`, since the outcome depends on the states of the workflow; `flow.sh decision` alone for the empty file. |
| The agent also changes the waiver registry | functional | The order of the states, read as text: `agent_check` before `decision`. |
| The instructions of the drafting agent; The instructions of the command | functional | The text of the prompt, the skills and the command. |
| A box in the middle of a line; A checked box after a sentence; Tasks and slices at their place; A box cited in inline code; A box after inline code | functional | `flow.sh gate boxes` in a temporary repository. |
| Drafting with a misplaced box; Another command on a misplaced box | functional | The state `boxes` of `flow-gate.yaml`, read as text like the one of `premerge`. |
| A branch already merged; A branch with its own commits; A branch without a worktree; A branch up to date; The same line changed on both sides | functional | `flow.sh init` with the real git, which decides between fast-forward, merge and conflict. |
| Uncommitted changes behind the base branch; Uncommitted changes on a branch up to date; A change archived on the base branch; A worktree on another branch; A missing base branch; A branch behind main in a run | functional | Same. |
| A conflict in the default output of awf | functional | `awf run`, since only its output shows what the user reads. |
| A current global pack; Another value of the key; An older global pack; No pack at all; A global pack without the option | functional | `setup.sh check` with the fake `awf` of the suite. |
| The files of a resolution; Another JSON file during a review; Another JSON file without a review; A new run on a waiting round | functional | `egm-review.sh` in a temporary project. |
