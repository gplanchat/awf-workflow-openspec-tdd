# Spec Delta

## Purpose

How the workflows that work on a proposal (`flow-propose`, `flow-update`, `flow-sync`, `flow-archive`, `flow-accept`)
open the branch `docs/propose-<change>`, and keep it up to date with the base branch (`BASE_BRANCH`, `main` by default).

## ADDED Requirements

### Requirement: An existing proposal branch receives the base branch
Outside a Susan run, when `docs/propose-<change>` lacks commits of the base branch, `flow.sh init` SHALL bring them in before it returns, whether the worktree exists or is created from the existing branch: by a fast-forward when the branch has no commit of its own, by a merge commit otherwise.

#### Scenario: A branch already merged
- **WHEN** every commit of `docs/propose-<change>` is in `main`, `main` has newer commits, and `init` runs
- **THEN** it exits with 0 and the branch is at the commit of `main`, without a merge commit

#### Scenario: A branch with its own commits
- **WHEN** `docs/propose-<change>` has a commit that `main` lacks, `main` has a newer commit on other files, and `init` runs
- **THEN** it exits with 0 and the worktree holds the files of both commits

#### Scenario: A branch without a worktree
- **WHEN** `docs/propose-<change>` exists without a worktree and is behind `main`, and `init` runs
- **THEN** the new worktree holds the latest commit of `main`

#### Scenario: A branch up to date
- **WHEN** `docs/propose-<change>` holds every commit of `main`
- **THEN** `init` exits with 0 and the branch does not move

### Requirement: A conflict with the base branch stops init
When the merge of the base branch fails, `flow.sh init` SHALL abort it, leave the branch and the files of the worktree as they were, and exit with 2. Its output SHALL name the branch, the files in conflict and the command that starts the merge by hand.

#### Scenario: The same line changed on both sides
- **WHEN** `main` and `docs/propose-<change>` each changed the same line of `notes.md`, and `init` runs
- **THEN** it exits with 2, its output holds `notes.md` and `git merge main`, the branch does not move and no merge is in progress

### Requirement: An uncommitted worktree is not updated
When the proposal branch lacks commits of the base branch and its worktree has uncommitted changes, untracked files included, `flow.sh init` SHALL change nothing and exit with 2. Its output SHALL name the worktree and ask to commit or remove the changes. When the branch lacks no commit, the uncommitted changes do not stop `init`.

#### Scenario: Uncommitted changes behind the base branch
- **WHEN** the worktree has an untracked file, `main` has a newer commit, and `init` runs
- **THEN** it exits with 2, its output names the worktree, the file stays and the branch does not move

#### Scenario: Uncommitted changes on a branch up to date
- **WHEN** the worktree has the uncommitted files of a review, and `main` has no newer commit
- **THEN** `init` exits with 0 and the files stay

### Requirement: Init checks the worktree it updates
`flow.sh init` SHALL exit with 2, naming the cause, when the base branch does not exist, when the worktree of the change is on another branch, or when a command other than `propose` finds no `openspec/changes/<change>` in the worktree once it is up to date.

#### Scenario: A change archived on the base branch
- **WHEN** the old worktree still holds the change, `main` has archived it, and `init update <change>` runs
- **THEN** it exits with 2 and says that the change is no longer in `openspec/changes`

#### Scenario: A worktree on another branch
- **WHEN** `.worktrees/propose-<change>` has the branch `other` checked out, and `init` runs
- **THEN** it exits with 2, its output holds `other`, and that branch does not move

#### Scenario: A missing base branch
- **WHEN** `BASE_BRANCH` names a branch that does not exist, and the worktree of the change exists
- **THEN** `init` exits with 2 and names that branch

### Requirement: A Susan run takes the branch as it is
In a Susan run (`NEXUS_AGENT_RUN_ID` set), `flow.sh init` SHALL switch the clone to `docs/propose-<change>` without bringing the base branch into it.

#### Scenario: A branch behind main in a run
- **WHEN** `docs/propose-<change>` is behind `main`, and `init` runs with `NEXUS_AGENT_RUN_ID`
- **THEN** it exits with 0, the clone is on that branch, and the branch does not move

### Requirement: A workflow stopped by init gives the reason
When `flow.sh init` exits with 2, the final message of `flow-propose`, `flow-update`, `flow-resolve`, `flow-sync`, `flow-archive` and `flow-accept` SHALL hold what it wrote on standard error.

#### Scenario: A conflict in the default output of awf
- **WHEN** `awf run` starts `flow-update` from the root of the repository, and the merge of `main` conflicts on `notes.md`
- **THEN** the output of `awf run` holds `notes.md`
