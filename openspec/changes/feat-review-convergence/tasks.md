# Tasks

## Definition of Done

- [ ] D1 The REVIEW phase passes at the thresholds of the project. Verified by: Manual
- [ ] D2 The README describes leads, downgrades, the rounds, `egm_reset` and the recording in every mode. Verified by: `grep -q 'note (lead)' README.md && grep -q 'egm_reset' README.md && grep -q 'rounds' README.md`
- [ ] D3 The main specs hold the requirements of the deltas. Verified by: `bash scripts/flow.sh gate synced feat-review-convergence`
- [ ] D4 The EGM review tests pass. Verified by: `node --test scripts/egm-review.test.mts`
- [ ] D5 The plugin tests pass, `egm_reset` included. Verified by: `node --test scripts/claude-plugin.test.mts`
- [ ] D6 The whole suite passes. Verified by: `make test`
- [ ] D7 The pack is 0.14.0 and the plugin flow 0.8.0. Verified by: `grep -q '^version: "0.14.0"' manifest.yaml && grep -q '^PACK_VERSION=0.14.0' claude-plugin/scripts/setup.sh && grep -q '"version": "0.8.0"' claude-plugin/.claude-plugin/plugin.json`

## 1. Evidence of a finding (D1)

- [ ] 1.1 Describe `confidence`, `evidence` and `failure` in the reviewer brief and the prompt: `prompts/egm-review.md` takes the JSON example, the table of the three levels, the 20-character minimum and the rule on `failure` from design D1; `egm-review.sh brief` names the three fields in its line on the Output Format; `skills/egm-reviewer/SKILL.md` gains the Job line of D1
  - [ ] 1.1.1 [ts] [functional] In `scripts/egm-review.test.mts`, `brief` prints `confidence`, `evidence` and `failure`, and `prompts/egm-review.md` holds `verified`, `inferred`, `unsourced`, `quote` and `20 characters`; then change `egm-review.sh brief`, the prompt and the skill

## 2. Checks of `save` (D2)

- [ ] 2.1 Make `egm-review.sh save` apply the three rules of design D2 in order after its shape check, and write the result in `.awf/status/egm/<reviewer>.json`: severity `Lead` with `lead.from`, severity `Major` with `downgraded.{from, reason}`, `confidence` `inferred` for a Major or a Nit whose quote fails; quote lookup with `tr -s '[:space:]' ' '` and `grep -F` on the whole file; an absolute path, a `..` segment or a missing regular file is `quote not found`
  - [ ] 2.1.1 [ts] [functional] In `scripts/egm-review.test.mts`, give the recorded answers of the existing tests (`FAKE_CLAUDE` and the answers passed to `save`) `confidence` `verified`, a quote of a fixture file of the change and a `failure` wherever they expect a Blocker, so that they keep their verdict; then recorded answers through `save`: a verified Blocker with `failure` whose quote is in the file at other lines stays a Blocker; a quote whose white space differs stays a Blocker; a missing file, a path `../outside.md` whose file exists next to the repository with the quote, a quote absent from the file and a quote of 19 characters give a Major with `quote not found` or `quote too short`; an `inferred` Blocker and a Blocker without `failure` give a Major with `no verified evidence`; a verified Major whose quote is absent stays a Major with `confidence` `inferred`; an `unsourced` finding and a finding without `confidence` give `Lead` with `lead.from`; then change `save`

## 3. Report, labels and findings (D2)

- [ ] 3.1 Add `Lead: "note (lead)"` to `LABELS`; make `report` write the section `Leads` after `Nit` and the text ` Downgraded from Blocker: <reason>.` on each downgraded finding; make `write_status` add `round`, `leads` and `downgraded` to `flow-review.json`; make `all_findings` carry `lead` and `downgraded`; `count`, `findings blocking` and the exit 10 of `report` stay filters on `Blocker`
  - [ ] 3.1.1 [ts] [functional] In `scripts/egm-review.test.mts`: `review.md` holds the section `Leads` with `note (lead)` and the reason of a downgraded Major; `flow-review.json` has `blockers` 1 and `leads` 2 for one Blocker and two leads from Blocker, and `downgraded`; `report` exits with 0 when every Blocker was downgraded; `findings blocking` exits with 3 when the only finding is a lead from Blocker, and `findings all` prints it as `note (lead)`; then change `egm-review.sh`
- [ ] 3.2 [docs] Describe in `README.md`, section "Review a change with EGM", the confidence and evidence of a finding, the checks of `save`, the label `note (lead)`, the section `Leads`, the reasons of a downgrade and the fields `round`, `leads` and `downgraded` of `flow-review.json`. Verified by: `grep -q 'note (lead)' README.md && grep -q 'quote not found' README.md`

## 4. Recording and history of the rounds (D3)

- [ ] 4.1 Make `record <change> <filter>` write `egm-review.json` and `egm-review.md` on any branch other than `${BASE_BRANCH:-main}` in every mode, commit them only in a Susan run, and apply the jq filter to the existing `rounds` (`[]` when missing) in both of its branches; make `report` pass the filter that appends `{round, commit, run, outcome}` and `decided` the filter that sets the outcome of the last entry; rewrite the header comment of `egm-review.sh` on the recording and on `rounds`
  - [ ] 4.1.1 [ts] [functional] In `scripts/egm-review.test.mts`, replace the test "outside a run, report records nothing in the change" with: outside a git work tree `report` writes nothing in the change (the case of `project()`, which has no repository); a local run on `docs/propose-<change>` writes `egm-review.json` and `egm-review.md` and `HEAD` does not move; a Susan run commits them alone; on `main` nothing is written; report then `decided revise` leaves one entry with the outcome `revise`; a report on an `egm-review.json` holding two entries appends a third; then change `record`, `report` and `decided`
- [ ] 4.2 [docs] Update `README.md`: the row of `flow-review` in the table of Susan runs, the paragraph on the fields of `egm-review.json` (`rounds`, `lead`, `downgraded`), and a sentence on the local run, where `egm-review.json` and `egm-review.md` stay uncommitted until the next commit of the flow. Verified by: `grep -q 'rounds' README.md && grep -q 'next commit of the flow' README.md`

## 5. Round count and reset in `init` (D3)

- [ ] 5.1 Make `egm-review.sh init <change> [<reset>] [<run>]` follow design D3 in order, before it clears `.awf/status/egm/`: the reset entry with `date -u +%FT%TZ` outside the base branch, the exit 4 with the resume line on a last outcome `waiting`, then round 2 after `revise` and round 1 otherwise; write the round to `.awf/status/egm/round` after the clear
  - [ ] 5.1.1 [ts] [functional] In `scripts/egm-review.test.mts`, `init` on fixture `egm-review.json` files: after `revise` it writes `2`; after `clean` or `accepted`, without the file and without `rounds` it writes `1`; with a last outcome `waiting` it exits with 4, its message holds `awf resume <run> --from check --input egm_decision=`, and the files of `.awf/status/egm/` stay; with `true` as reset after `revise` it appends `{reset: true, run, date}` and writes `1`; then change `init`

## 6. Brief of round 2 (D4)

- [ ] 6.1 Make `egm-review.sh brief` read `.awf/status/egm/round` and, in round 2, append the heading "Findings of round 1" with the findings of `egm-review.json` in the format of `findings all` and the rule of design D4, then the heading "Changes since round 1" with `git diff <commit of the last entry> -- <change_files all>` in a fenced block, or the sentence of D4 when the commit is not in the clone
  - [ ] 6.1.1 [ts] [functional] In `scripts/egm-review.test.mts`, in a temporary repository with a commit of round 1 and an uncommitted edit of `design.md`: the brief of round 2 holds the findings, the rule and a diff with that edit and no line of `egm-review.json` or `egm-review.md`; the brief of round 1 holds neither; an unknown commit gives the sentence and no diff; then change `brief`

## 7. Answers of round 2 (D3)

- [ ] 7.1 Make `egm-review.sh ask` pass `--options proceed,abandon` without `--recommended`, and the question of design D3, in round 2; make `egm-review.sh decided` read the round from the last entry of `rounds` and exit with 2 and the message of D3 on `revise` in round 2, before any write
  - [ ] 7.1.1 [ts] [functional] In `scripts/egm-review.test.mts`: `ask` in round 2 prints the options `proceed, abandon` and no `recommended`; `decided <change> <run> revise` in round 2 exits with 2, its message names the change, `proceed` and `abandon`, and the outcome of the last entry stays `waiting`; then change `ask` and `decided`

## 8. Routes of `flow-review` (D3)

- [ ] 8.1 Change `workflows/flow-review.yaml` as in design D3: version 1.4.0; input `egm_reset` (`type: string`, `default: "false"`); `init` called with `'{{.inputs.egm_reset}}' {{.workflow.ID}}` and a transition on exit 4 to the step `init_stopped` (`exit 4`, `on_failure` with `{{.states.init.Stderr}}` and status 4); a first transition of `decided` on exit 2 to `decided_stopped` (`exit 2`, `on_failure` with `{{.states.decided.Stderr}}` and status 2); a description that names status 4, `rounds`, `egm_reset` and the recording in every mode. Change the description of `workflows/egm-reviewer.yaml`, version 1.0.1, to name the checks of `save`
  - [ ] 8.1.1 [ts] [integration] In `scripts/egm-review.test.mts`, with awf installed (skipped otherwise, like the existing `flow-review` tests): a run whose only Blocker is unsourced ends in `done` with `status` `clean`; a run on a change whose last round is `waiting` fails with the message of `init` and the resume line; a round 2 run resumed with `egm_decision=revise` fails with the message of `decided`; then change the two workflows

## 9. Plugin flow commands (D3, D5)

- [ ] 9.1 Change `claude-plugin/commands/review.md`: step 3 gives the leads and the downgraded findings, and says that `egm-review.json` and `egm-review.md` stay uncommitted in the change until the next commit of the flow; step 4 offers `proceed` and `abandon` only when `round` of `flow-review.json` is 2; step 5 recognises the message of `init` on a round without an answer and shows it; a guardrail says that no command passes `egm_reset` and that a person types it to start the review again. Change `claude-plugin/commands/brainstorm.md` step 4 with the rules of design D5
  - [ ] 9.1.1 [ts] [functional] In `scripts/claude-plugin.test.mts`: no file of `claude-plugin/commands/` passes `egm_reset=`; `review.md` names the round without an answer and the two answers of round 2; `brainstorm.md` holds `Hypothesis`, `Review rounds`, `confidence`, `Later`, `Continue refining` and the stop after the second round; then change the two commands
- [ ] 9.2 [docs] Update the paragraph of `README.md` on `/flow:brainstorm`: two rounds at most, the round count in the concepts brief, and the section `Later`. Verified by: `grep -q 'Review rounds' README.md`

## 10. Release

- [ ] 10.1 [outillage] Set `version` to `"0.14.0"` in `manifest.yaml` and `PACK_VERSION=0.14.0` in `claude-plugin/scripts/setup.sh`. Verified by: `grep -q '^version: "0.14.0"' manifest.yaml && grep -q '^PACK_VERSION=0.14.0' claude-plugin/scripts/setup.sh`
- [ ] 10.2 [outillage] Set `version` to `"0.8.0"` in `claude-plugin/.claude-plugin/plugin.json`. Verified by: `grep -q '"version": "0.8.0"' claude-plugin/.claude-plugin/plugin.json`
