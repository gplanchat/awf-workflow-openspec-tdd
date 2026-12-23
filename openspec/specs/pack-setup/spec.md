# pack-setup Specification

## Purpose

What the check of `/flow:setup` (`setup.sh check`, `report` and `hook` in the plugin flow) requires of the openspec-tdd
pack, whether a project installs it in its own `.awf/` folder or uses the global one of awf.

## Requirements

### Requirement: A project states that it uses the global pack
When `.awf/commands.yaml` of the main worktree has the line `pack: global` and the project has no copy of the pack, the check SHALL accept a global pack whose version is at least the one that the plugin calls.

#### Scenario: A current global pack
- **WHEN** the project has `pack: global`, no copy of the pack, and the global pack has the version that the plugin calls
- **THEN** `setup.sh check` exits with 0 and prints nothing

#### Scenario: Another value of the key
- **WHEN** `.awf/commands.yaml` has `pack: project`, or `# pack: global` as a comment, and the pack is only global
- **THEN** the check reports a pack installed outside the project only

### Requirement: The fixes of a global pack stay global
With `pack: global` and no copy in the project, the check SHALL report a global pack older than the version that the plugin calls, and a pack that is not installed at all, each with a `Fix:` command that installs it with `--global`.

#### Scenario: An older global pack
- **WHEN** the project has `pack: global` and the global pack is 0.1.1
- **THEN** the check exits with 1 and prints a line that holds `0.1.1` and a `Fix:` command with `--global`

#### Scenario: No pack at all
- **WHEN** the project has `pack: global` and no pack is installed
- **THEN** the check exits with 1 and its `Fix:` command holds `--global`

### Requirement: The check names the option of the global pack
Without `pack: global`, the check SHALL still report a pack installed outside the project only. That line SHALL name `pack: global` and `.awf/commands.yaml` before its `Fix:` command, and `/flow:setup` SHALL ask the user which of the two applies before it runs that command.

#### Scenario: A global pack without the option
- **WHEN** the pack is installed outside the project only and `.awf/commands.yaml` does not exist
- **THEN** the check exits with 1, and its line holds `pack: global`, `.awf/commands.yaml` and, at the end, the `Fix:` command that installs the pack in the project
