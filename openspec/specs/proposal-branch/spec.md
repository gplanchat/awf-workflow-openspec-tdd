# proposal-branch Specification

## Purpose

How `flow-propose`, `flow-update`, `flow-resolve`, `flow-sync` and `flow-archive` open the branch
`docs/propose-<change>` and keep it up to date with the base branch (`BASE_BRANCH`, `main` by default). `flow-accept`
opens the same branch and takes it as it is, since it merges it into the base branch.

## Requirements

### Requirement: An existing proposal branch receives the base branch
Outside a Susan run, when `flow-propose`, `flow-update`, `flow-resolve`, `flow-sync` or `flow-archive` calls `flow.sh init` and `docs/propose-<change>` lacks commits of the base branch, `init` SHALL bring them in before it returns, whether the worktree exists or is created from the existing branch: by a fast-forward when the branch has no commit of its own, by a merge commit otherwise.

#### Scenario: A branch already merged
- **WHEN** every commit of `docs/propose-<change>` is in `main`, `main` has newer commits, the worktree has no uncommitted change, and `init sync <change>` runs
- **THEN** it exits with 0 and the branch is at the commit of `main`, without a merge commit

#### Scenario: A branch with its own commits
- **WHEN** `docs/propose-<change>` has a commit that `main` lacks, `main` has a newer commit on other files, and `init update <change>` runs
- **THEN** it exits with 0 and the worktree holds the files of both commits

#### Scenario: A branch without a worktree
- **WHEN** `docs/propose-<change>` exists without a worktree and is behind `main`, and `init update <change>` runs
- **THEN** the new worktree holds the latest commit of `main`

#### Scenario: A branch up to date
- **WHEN** `docs/propose-<change>` holds every commit of `main`, and `init update <change>` runs
- **THEN** it exits with 0 and the branch does not move

### Requirement: The acceptance takes the branch as it is
`flow.sh init accept <change>` SHALL open the worktree of `docs/propose-<change>` without bringing the base branch into it, committing any file or running the checks of the update.

#### Scenario: An acceptance behind the base branch
- **WHEN** `docs/propose-<change>` is behind `main`, its worktree has the uncommitted files of a review, and `init accept <change>` runs
- **THEN** it exits with 0, the branch does not move and the files stay uncommitted

### Requirement: The files of a review are committed before the update
When the proposal branch lacks commits of the base branch and the only uncommitted files of its worktree are `egm-review.json` and `egm-review.md` of `openspec/changes/<change>/`, `flow.sh init` SHALL commit them alone on the proposal branch, then bring the base branch in. When that commit fails, it SHALL exit with 2 without starting the merge.

#### Scenario: A review before the base branch moved
- **WHEN** the worktree has the uncommitted `egm-review.json` and `egm-review.md` of the change, `main` has a newer commit, and `init update <change>` runs
- **THEN** it exits with 0, a commit of the branch holds these two files only, and the worktree holds the latest commit of `main`

### Requirement: A conflict with the base branch stops init
When the merge of the base branch fails, `flow.sh init` SHALL abort it, leave the branch at the commit it had just before the merge, and exit with 2. A commit of the files of a review made before the merge stays. The output SHALL name the branch, the files in conflict and the command that starts the merge by hand.

#### Scenario: The same line changed on both sides
- **WHEN** `main` and `docs/propose-<change>` each changed the same line of `notes.md`, the worktree has no uncommitted change, and `init update <change>` runs
- **THEN** it exits with 2, its output holds `notes.md` and `git merge main`, the branch does not move and no merge is in progress

#### Scenario: A conflict after the commit of a review
- **WHEN** the same conflict exists and the worktree has the uncommitted files of a review
- **THEN** `init` exits with 2, the branch has one more commit, which holds these files only, and no merge is in progress

### Requirement: Other uncommitted files stop the update
When the proposal branch lacks commits of the base branch and its worktree has uncommitted files other than the two files of the review, untracked files included, `flow.sh init` SHALL commit nothing, change nothing and exit with 2. Its output SHALL name the worktree and ask to commit or remove these files. When the branch lacks no commit, the uncommitted files do not stop `init` and stay uncommitted.

#### Scenario: Uncommitted changes behind the base branch
- **WHEN** the worktree has an untracked file and the uncommitted files of a review, `main` has a newer commit, and `init update <change>` runs
- **THEN** it exits with 2, its output names the worktree, every file stays uncommitted and the branch does not move

#### Scenario: Uncommitted changes on a branch up to date
- **WHEN** the worktree has the uncommitted files of a review, `main` has no newer commit, and `init update <change>` runs
- **THEN** it exits with 0, the files stay uncommitted and the branch does not move

### Requirement: Init checks the worktree it updates
For the commands that update the branch, `flow.sh init` SHALL exit with 2, naming the cause, when the base branch does not exist, when the worktree of the change is on another branch, or when a command other than `propose` finds no `openspec/changes/<change>` in the worktree once it is up to date.

#### Scenario: A change archived on the base branch
- **WHEN** the old worktree still holds the change, `main` has archived it, and `init update <change>` runs
- **THEN** it exits with 2 and says that the change is no longer in `openspec/changes`

#### Scenario: A worktree on another branch
- **WHEN** `.worktrees/propose-<change>` has the branch `other` checked out, and `init update <change>` runs
- **THEN** it exits with 2, its output holds `other`, and that branch does not move

#### Scenario: A missing base branch
- **WHEN** `BASE_BRANCH` names a branch that does not exist, the worktree of the change exists, and `init update <change>` runs
- **THEN** it exits with 2 and names that branch

### Requirement: A Susan run takes the branch as it is
In a Susan run (`NEXUS_AGENT_RUN_ID` set), `flow.sh init` SHALL switch the clone to `docs/propose-<change>` without bringing the base branch into it.

#### Scenario: A branch behind main in a run
- **WHEN** `docs/propose-<change>` is behind `main`, and `init update <change>` runs with `NEXUS_AGENT_RUN_ID`
- **THEN** it exits with 0, the clone is on that branch, and the branch does not move

### Requirement: A workflow stopped by init gives the reason
When `flow.sh init` exits with 2, the final message of `flow-propose`, `flow-update`, `flow-resolve`, `flow-sync` and `flow-archive` SHALL hold what it wrote on standard error.

#### Scenario: A conflict in the default output of awf
- **WHEN** `awf run` starts `flow-update` from the root of the repository, and the merge of `main` conflicts on `notes.md`
- **THEN** the output of `awf run` holds `notes.md`
