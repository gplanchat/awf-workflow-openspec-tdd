#!/usr/bin/env bash
# EGM review of an OpenSpec change (Elephant-Goldfish Model, github.com/google/elephant-goldfish-model): the steps of
# flow-review. Each reviewer is a persona of the installed EGM plugin, run by a fresh agent with no prior context.
#
#   egm-review.sh root                      prints the EGM root: $EGM_ROOT, else the highest version installed by
#                                           Claude Code under ${CLAUDE_CONFIG_DIR:-~/.claude}/plugins/cache/egm/egm/;
#                                           exit 2 when none has an agents/ directory
#   egm-review.sh init <change>             checks the change and the EGM root, removes the files of the last review
#                                           from .awf/status/egm/ (<reviewer>.json, <reviewer>.err, review.md, round),
#                                           keeps every other file there, and writes the round to
#                                           .awf/status/egm/round: 2 after a round answered revise, else 1 (always 1
#                                           on the base branch and outside a git work tree); exit 4, removing nothing,
#                                           when the last round still waits for a decision
#   egm-review.sh decide <decision>         prints the decision: none, proceed, revise or abandon; exit 2 otherwise
#   egm-review.sh reviewers                 JSON list of the reviewers, in the order of the EGM stages
#   egm-review.sh brief <change> <reviewer> prints the instructions of one reviewer: the text of its persona and of its
#                                           standard, and the files of the change to read; in round 2, the findings
#                                           recorded in egm-review.json and the diff of the change since round 1
#   egm-review.sh save <reviewer>           reads the reviewer's JSON on stdin into .awf/status/egm/<reviewer>.json;
#                                           exit 30 when it is not {"findings":[{severity,scope,finding,recommendation}]}
#   egm-review.sh report <change> <run>     writes .awf/status/egm/review.md and .awf/status/flow-review.json;
#                                           exit 0 without a Blocker, 10 with one, 30 when a reviewer has no .json
#   egm-review.sh ask <change> <run>        files the question about the Blockers through the ask operation of the
#                                           command contract (commands.sh ask); in round 2, proceed and abandon
#                                           only, with no recommended answer
#   egm-review.sh decided <change> <run> <decision>
#                                           records the decision in .awf/status/flow-review.json; exit 4, writing
#                                           nothing, when the entry of <run> in rounds is not the last one, or on
#                                           revise in round 2 (.awf/status/egm/round, else the entry of <run>)
#   egm-review.sh findings <change> <blocking|all>
#                                           prints the findings as Conventional Comments, one list item each, Blockers
#                                           only or all: from .awf/status/egm/, else from the egm-review.json recorded
#                                           in the change; exit 2 without a review, 3 without a matching finding
#
# In a Susan run (NEXUS_AGENT_RUN_ID set), init and decided move the clone to docs/propose-<change> when that branch
# exists (locally or on origin), and never create it.
#
# report and decided record the review in the change, openspec/changes/<change>/egm-review.md and egm-review.json, on
# any branch but $BASE_BRANCH (main), in every mode: a Susan run commits the two files alone, a local run leaves them
# uncommitted. On the base branch, on a detached HEAD and outside a git work tree, nothing is written in the change.
# egm-review.json: the fields of flow-review.json, plus
# findings[{reviewer, severity, label, scope, finding, recommendation}], label being the Conventional Comment label, and
# rounds[{round, commit, run, outcome}], kept across writes: report appends the round with the outcome clean or
# waiting, decided sets the outcome of the entry of its run to accepted, revise or abandoned. Deleting rounds from
# egm-review.json starts the review again from round 1.
#
# The feature part of a change is proposal.md, design.md and specs/; its implementation plan is tasks.md.
set -u

here=$(cd "$(dirname "$0")" && pwd)
status_dir=.awf/status/egm

die() { # die <code> <message>...
  local code=$1
  shift
  printf '%s\n' "$@" >&2
  exit "$code"
}

check_change() {
  [[ ${1:-} =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] ||
    die 2 "The change name \"${1:-}\" is not in kebab-case." "Use lowercase letters, digits and hyphens, for example my-feature."
}

run_mode() { [[ -n ${NEXUS_AGENT_RUN_ID:-} ]]; }

# on_proposal_branch <change>: in a run, moves the clone to docs/propose-<change> when that branch exists; creates none.
on_proposal_branch() {
  local branch=docs/propose-$1
  run_mode || return 0
  [[ $(git branch --show-current) == "$branch" ]] && return 0
  if git show-ref --verify --quiet "refs/heads/$branch" || git show-ref --verify --quiet "refs/remotes/origin/$branch"; then
    git switch -q "$branch" >&2 ||
      die 2 "Run mode: the switch to branch $branch failed." "The clone has uncommitted changes that the switch would overwrite: see the git message above."
  fi
}

# Conventional Comment label of each EGM severity.
LABELS='{"Blocker": "issue (blocking)", "Major": "issue (non-blocking)", "Nit": "nitpick (non-blocking)", "Lead": "note (lead)"}'

# answers: the path of each existing .awf/status/egm/<reviewer>.json, one per line, in the order of REVIEWERS. Another
# JSON file of that folder is no answer.
answers() {
  local reviewer
  for reviewer in $(jq -r '.[]' <<<"$REVIEWERS"); do
    if [[ -f $status_dir/$reviewer.json ]]; then printf '%s\n' "$status_dir/$reviewer.json"; fi
  done
}

# all_findings: the findings of .awf/status/egm/<reviewer>.json, with their reviewer and label, as a JSON array.
all_findings() {
  local reviewer
  for reviewer in $(jq -r '.[]' <<<"$REVIEWERS"); do
    [[ -f $status_dir/$reviewer.json ]] || continue
    jq -c --arg r "$reviewer" --argjson labels "$LABELS" '.findings[] | {reviewer: $r, severity, label: $labels[.severity], scope: (.scope // "?"), finding, recommendation: (.recommendation // "")}' "$status_dir/$reviewer.json"
  done | jq -s .
}

# record <change> <filter>: writes egm-review.md and egm-review.json into the change on any branch but the base branch,
# applying the jq <filter> to its rounds; commits them in a Susan run only.
record() {
  local change=$1 filter=$2 dir=openspec/changes/$1 base=${BASE_BRANCH:-main} branch typed rounds status=.awf/status/flow-review.json
  branch=$(git branch --show-current 2>/dev/null)
  [[ -n $branch ]] || return 0
  if [[ $branch == "$base" ]]; then
    echo "The review is not recorded in the change on $base: only docs/propose-$change records it." >&2
    return 0
  fi
  rounds=$(jq -c '.rounds // []' "$dir/egm-review.json" 2>/dev/null) || rounds='[]'
  rounds=$(jq -c --argjson round "$(jq .round "$status")" --arg commit "$(jq -r .commit "$status")" --arg run "$(jq -r .run "$status")" "$filter" <<<"$rounds")
  if [[ -n $(answers) ]]; then
    jq --argjson findings "$(all_findings)" --argjson rounds "$rounds" '. + {report: "'"$dir"'/egm-review.md", findings: $findings, rounds: $rounds}' "$status" >"$dir/egm-review.json"
    cp "$status_dir/review.md" "$dir/egm-review.md"
  elif [[ -f $dir/egm-review.json ]]; then
    # A resumed run in a fresh clone: only the decision changes.
    jq --arg s "$(jq -r .status "$status")" --argjson rounds "$rounds" '.status = $s | .rounds = $rounds' "$dir/egm-review.json" >"$dir/egm-review.json.tmp" && mv "$dir/egm-review.json.tmp" "$dir/egm-review.json"
  else
    return 0
  fi
  run_mode || return 0
  git add -- "$dir/egm-review.json" "$dir/egm-review.md" 2>/dev/null || git add -- "$dir/egm-review.json"
  git diff --cached --quiet -- "$dir/egm-review.json" "$dir/egm-review.md" && return 0
  typed=$(bash "$here/openspec-tasks.sh" branch "$change") || exit 2
  git commit -q -m "docs(${typed#*/}): record the EGM review of change $change" -- "$dir/egm-review.json" "$dir/egm-review.md" >&2 ||
    die 30 "Run mode: the commit of the EGM review failed."
}

egm_root() {
  local root
  if [[ -n ${EGM_ROOT:-} ]]; then
    root=$EGM_ROOT
  else
    root=$(ls -d "${CLAUDE_CONFIG_DIR:-$HOME/.claude}"/plugins/cache/egm/egm/*/ 2>/dev/null | sort -V | tail -n1)
    root=${root%/}
  fi
  [[ -n $root && -d $root/agents ]] ||
    die 2 "The EGM plugin cannot be found${root:+ in $root}." \
      "Install it in Claude Code (claude plugin marketplace add google/elephant-goldfish-model, then claude plugin install egm@egm), or set EGM_ROOT to a copy of github.com/google/elephant-goldfish-model."
  printf '%s\n' "$root"
}

# reviewer -> persona file, document standard (or -), scope (feature, plan or all)
reviewer_spec() {
  case $1 in
    zoom-out) echo "zoom_out zoom-out-standard all" ;;
    comprehension) echo "comprehension - all" ;;
    design) echo "design_critic feature-spec-standard feature" ;;
    structural) echo "structural feature-spec-standard feature" ;;
    style) echo "style - all" ;;
    implementation-readiness) echo "implementation_readiness implementation-readiness-standard plan" ;;
    codebase-details) echo "codebase_details implementation-readiness-standard plan" ;;
    *) die 2 "Unknown reviewer \"$1\"." ;;
  esac
}

REVIEWERS='["zoom-out","comprehension","design","structural","style","implementation-readiness","codebase-details"]'

change_files() { # change_files <change> <scope>: the files of the change a reviewer reads
  local dir=openspec/changes/$1
  case $2 in
    feature | all)
      for file in "$dir/proposal.md" "$dir/design.md"; do [[ -f $file ]] && echo "$file"; done
      find "$dir/specs" -name spec.md 2>/dev/null | sort
      ;;
  esac
  case $2 in
    plan) [[ -f $dir/design.md ]] && echo "$dir/design.md (context only)" ;;
  esac
  case $2 in
    plan | all) [[ -f $dir/tasks.md ]] && echo "$dir/tasks.md" ;;
  esac
}

op_init() {
  local change=${1:-}
  check_change "$change"
  on_proposal_branch "$change"
  [[ -f openspec/changes/$change/proposal.md ]] ||
    die 2 "The change $change has no openspec/changes/$change/proposal.md here." "Run flow-review where the change is drafted, for example in .worktrees/propose-$change."
  egm_root >/dev/null || exit $?
  local json=openspec/changes/$change/egm-review.json branch last='' run round=1 reviewer
  branch=$(git branch --show-current 2>/dev/null)
  if [[ -n $branch && $branch != "${BASE_BRANCH:-main}" ]]; then
    last=$(jq -r '.rounds[-1].outcome // empty' "$json" 2>/dev/null)
  fi
  if [[ $last == waiting ]]; then
    run=$(jq -r '.rounds[-1].run' "$json")
    die 4 "The last round of the review of $change waits for a decision: a new review would overwrite its findings." \
      "To answer it: awf resume $run --from check --input egm_decision=<proceed|revise|abandon>" \
      "If that run can no longer be resumed: delete rounds from $json, then run flow-review again."
  fi
  [[ $last == revise ]] && round=2
  mkdir -p "$status_dir" && rm -f "$status_dir/review.md" "$status_dir/round" || exit 2
  for reviewer in $(jq -r '.[]' <<<"$REVIEWERS"); do
    rm -f "$status_dir/$reviewer.json" "$status_dir/$reviewer.err" || exit 2
  done
  echo "$round" >"$status_dir/round"
}

op_decide() {
  case ${1:-} in
    none | proceed | revise | abandon) printf '%s' "$1" ;;
    *) die 2 "The decision \"${1:-}\" is not one of none, proceed, revise or abandon." ;;
  esac
}

op_brief() {
  local change=${1:-} reviewer=${2:-} root spec persona standard scope
  check_change "$change"
  root=$(egm_root) || exit $?
  spec=$(reviewer_spec "$reviewer") || exit 2
  read -r persona standard scope <<<"$spec"
  [[ -f $root/agents/$persona.md ]] || die 2 "The EGM persona $root/agents/$persona.md is missing." "Update the EGM plugin, or point EGM_ROOT at a complete copy."
  # The persona and the standard are given as text: the reviewer reads nothing outside the repository.
  printf '<persona>\n%s\n</persona>\n\nApply the persona above in Mode: REVIEW.\n' "$(awk 'NR == 1 && /^---$/ { front = 1; next } front && /^---$/ { front = 0; next } !front' "$root/agents/$persona.md")"
  if [[ $standard != - ]]; then printf '\n<target_standard>\n%s\n</target_standard>\n' "$(cat "$root/resources/document_standards/$standard.md")"; fi
  printf '\nThe Output Format of the persona does not apply: report the same fields (severity, scope, finding, recommendation), with confidence, evidence and failure, in the JSON object described at the end of this prompt.\n'
  printf '\nThe document under review is the OpenSpec change "%s". Read these files, and the files they link to:\n' "$change"
  change_files "$change" "$scope" | sed 's/^/- /'
  case $scope in
    feature) printf '\nThese files form the feature specification; tasks.md, the implementation plan, is out of scope.\n' ;;
    plan) printf '\nReview the implementation plan, tasks.md, against the design and the code of the repository.\n' ;;
  esac
  [[ $(cat "$status_dir/round" 2>/dev/null) == 2 ]] || return 0
  # Round 2: the findings recorded in the change, never .awf/status/egm/, which holds the answers of the current round.
  local json=openspec/changes/$change/egm-review.json commit files
  printf '\nFindings of round 1\n\n'
  jq -c '.findings // []' "$json" 2>/dev/null | format_findings
  printf '\nA finding that round 1 raised and the fixes addressed is not raised again, unless the fix itself is wrong.\n'
  printf '\nChanges since round 1\n\n'
  commit=$(jq -r '.rounds[-1].commit // empty' "$json" 2>/dev/null)
  if [[ -z $commit ]] || ! git cat-file -e "$commit^{commit}" 2>/dev/null; then
    printf 'The commit of round 1 is not in this clone: no diff.\n'
    return 0
  fi
  mapfile -t files < <(change_files "$change" all)
  printf '```diff\n%s\n```\n' "$(git diff "$commit" -- "${files[@]}")"
}

op_save() {
  local reviewer=${1:-} status=${2:-completed} exit_code=${3:-0} raw json err
  reviewer_spec "$reviewer" >/dev/null || exit 2
  mkdir -p "$status_dir"
  err=$status_dir/$reviewer.err
  raw=$(cat)
  if [[ $status != completed ]]; then
    {
      printf 'status: %s\nexit code: %s\n\nstderr:\n' "$status" "$exit_code"
      if { true <&3; } 2>/dev/null; then cat <&3; fi
      printf '\noutput:\n%s\n' "$raw"
      printf '\nawf keeps its own error for the step in the run transcript: transcripts/<run>.jsonl under its storage directory (--storage).\n'
    } >"$err"
    die 30 "The reviewer $reviewer failed (status $status, exit code $exit_code): see $err."
  fi
  # The answer may carry text around the JSON object (awf's output_format: json fails the step on it): read the first
  # value that starts at {"findings".
  json=$raw
  if [[ $raw =~ \{[[:space:]]*\"findings\" ]]; then json=${BASH_REMATCH[0]}${raw#*"${BASH_REMATCH[0]}"}; fi
  json=$(jq -nc input 2>/dev/null <<<"$json")
  if ! jq -e '(.findings | type == "array") and all(.findings[]; (.severity | IN("Blocker","Major","Nit")) and (.finding | type == "string"))' >/dev/null 2>&1 <<<"$json"; then
    printf '%s\n' "$raw" >"$err"
    die 30 "The reviewer $reviewer returned no valid findings: its answer, in $err, holds no {\"findings\":[{\"severity\":\"Blocker|Major|Nit\",\"scope\":...,\"finding\":...,\"recommendation\":...}]}."
  fi
  local checked=() finding
  while IFS= read -r finding; do checked+=("$(check_finding "$finding")"); done < <(jq -c '.findings[]' <<<"$json")
  printf '%s\n' "${checked[@]}" | jq -sc --argjson answer "$json" '$answer + {findings: .}' >"$status_dir/$reviewer.json"
}

# normalise: removes * and backticks, collapses each run of white space to one space, trims both ends.
normalise() { tr -d '*`' | tr -s '[:space:]' ' ' | sed 's/^ //; s/ $//'; }

# evidence_reason <finding>: prints why the evidence of a verified finding does not hold, nothing when it does.
evidence_reason() {
  local path quote
  path=$(jq -r '(.evidence | objects | .path | strings) // ""' <<<"$1")
  quote=$(jq -r '(.evidence | objects | .quote | strings) // ""' <<<"$1" | normalise)
  if [[ -z $path || -z $quote ]]; then echo 'quote not found'; return; fi
  if (( ${#quote} < 20 )); then echo 'quote too short'; return; fi
  # A path outside the repository, or one holding the answers and the findings of a review, counts as not found.
  if [[ $path == /* || /$path/ == */../* || $path == .awf/* || $path == openspec/changes/*/egm-review.* || ! -f $path ]]; then
    echo 'quote not found'
    return
  fi
  normalise <"$path" | grep -qF -e "$quote" || echo 'quote not found'
}

# check_finding <finding>: prints the finding as stored, after the checks of its confidence and evidence.
check_finding() {
  local severity confidence reason=''
  severity=$(jq -r .severity <<<"$1")
  confidence=$(jq -r '.confidence // ""' <<<"$1")
  if [[ $confidence == unsourced ]]; then
    jq -c '.lead = {from: .severity} | .severity = "Lead"' <<<"$1"
    return
  fi
  if [[ $severity == Blocker && $confidence != verified ]]; then
    reason='no verified evidence'
  elif [[ $severity == Blocker ]] && ! jq -e '.failure | strings | length > 0' >/dev/null <<<"$1"; then
    reason='no failure case'
  elif [[ $confidence == verified ]]; then
    reason=$(evidence_reason "$1")
  fi
  if [[ -z $reason ]]; then
    printf '%s\n' "$1"
  elif [[ $severity == Blocker ]]; then
    jq -c --arg r "$reason" '.severity = "Major" | .downgraded = {from: "Blocker", reason: $r}' <<<"$1"
  else
    jq -c '.confidence = "inferred"' <<<"$1"
  fi
}

count() { # count <severity>
  answers | xargs -r cat | jq -s --arg s "$1" '[.[].findings[] | select(.severity == $s)] | length'
}

count_downgraded() {
  answers | xargs -r cat | jq -s '[.[].findings[] | select(.downgraded)] | length'
}

write_status() { # write_status <change> <run> <status>
  mkdir -p .awf/status
  # The commit reviewed: a review of an older version of the change does not count for /flow:accept.
  jq -n --arg change "$1" --arg run "$2" --arg status "$3" --arg commit "$(git rev-parse HEAD 2>/dev/null)" --argjson blockers "$(count Blocker)" --argjson majors "$(count Major)" --argjson nits "$(count Nit)" \
    --argjson leads "$(count Lead)" --argjson downgraded "$(count_downgraded)" --argjson round "$(cat "$status_dir/round" 2>/dev/null || echo 1)" \
    '{change: $change, run: $run, commit: $commit, round: $round, blockers: $blockers, majors: $majors, nits: $nits, leads: $leads, downgraded: $downgraded, report: ".awf/status/egm/review.md", status: $status}' >.awf/status/flow-review.json
}

op_report() {
  local change=${1:-} run=${2:-} reviewer severity missing=()
  check_change "$change"
  # The reviewers run in a best_effort parallel state, which never fails in awf: a reviewer without its .json
  # failed, and a report without it would read as a clean review.
  for reviewer in $(jq -r '.[]' <<<"$REVIEWERS"); do
    [[ -f $status_dir/$reviewer.json ]] && continue
    if [[ -f $status_dir/$reviewer.err ]]; then
      missing+=("- $reviewer: see $status_dir/$reviewer.err")
    else
      missing+=("- $reviewer: no $status_dir/$reviewer.err, so its brief failed: see the run output")
    fi
  done
  ((${#missing[@]} == 0)) ||
    die 30 "${#missing[@]} EGM reviewer(s) gave no findings, so the review is incomplete and no report is written:" "${missing[@]}" \
      "Fix the cause given there, then run flow-review again."
  {
    printf '# EGM review of %s\n\nBlockers: %s, Majors: %s, Nits: %s.\n' "$change" "$(count Blocker)" "$(count Major)" "$(count Nit)"
    for severity in Blocker Major Nit Lead; do
      printf '\n## %s\n' "${severity/Lead/Leads}"
      for reviewer in $(jq -r '.[]' <<<"$REVIEWERS"); do
        [[ -f $status_dir/$reviewer.json ]] || continue
        # Conventional Comments: Blocker is an issue (blocking), Major an issue (non-blocking), Nit a nitpick (non-blocking).
        jq -r --arg s "$severity" --arg r "$reviewer" --argjson labels "$LABELS" '$labels[$s] as $label | .findings[] | select(.severity == $s) | "\n- **\($label):** \(.finding)\n  Scope: `\(.scope // "?")`, reviewer \($r).\(if .downgraded then " Downgraded from \(.downgraded.from): \(.downgraded.reason)." else "" end)\(if .recommendation then "\n  Recommendation: \(.recommendation)" else "" end)"' "$status_dir/$reviewer.json"
      done
    done
  } >"$status_dir/review.md"
  if [[ $(count Blocker) -gt 0 ]]; then
    write_status "$change" "$run" waiting
    record "$change" '. + [{round: $round, commit: $commit, run: $run, outcome: "waiting"}]'
    exit 10
  fi
  write_status "$change" "$run" clean
  record "$change" '. + [{round: $round, commit: $commit, run: $run, outcome: "clean"}]'
}

op_ask() {
  local change=${1:-} run=${2:-}
  check_change "$change"
  if [[ $(cat "$status_dir/round" 2>/dev/null) == 2 ]]; then
    bash "$here/commands.sh" ask --run "$run" --kind decision \
      --question "Round 2 of the EGM review of $change, after a revise, found $(count Blocker) blocking issue(s), listed in .awf/status/egm/review.md. Proceed to acceptance with these findings, or abandon the change?" \
      --options proceed,abandon --resume-step check --input egm_decision
    return
  fi
  bash "$here/commands.sh" ask --run "$run" --kind decision \
    --question "The EGM review of $change found $(count Blocker) blocking issue(s), listed in .awf/status/egm/review.md. Proceed to acceptance, revise the change, or abandon it?" \
    --options proceed,revise,abandon --recommended revise --resume-step check --input egm_decision
}

op_decided() {
  local change=${1:-} run=${2:-} outcome rounds last round
  check_change "$change"
  on_proposal_branch "$change"
  case ${3:-} in
    proceed) outcome=accepted ;;
    revise) outcome=revise ;;
    abandon) outcome=abandoned ;;
    *) die 2 "The decision \"${3:-}\" is not one of proceed, revise or abandon." ;;
  esac
  rounds=$(jq -c '.rounds // []' "openspec/changes/$change/egm-review.json" 2>/dev/null) || rounds='[]'
  last=$(jq -r '.[-1].run // empty' <<<"$rounds")
  if [[ -n $last && $last != "$run" ]] && jq -e --arg run "$run" 'any(.[]; .run == $run)' <<<"$rounds" >/dev/null; then
    die 4 "The run $run answers an older round of the EGM review of $change: run $last reviewed the change after it. Answer the last round, or run flow-review again."
  fi
  # A fresh clone has no round file: the round of the entry of the run, else 1.
  round=$(cat "$status_dir/round" 2>/dev/null) || round=$(jq -r --arg run "$run" '[.[] | select(.run == $run)][0].round // 1' <<<"$rounds")
  [[ $outcome == revise && $round == 2 ]] &&
    die 4 "The change $change is in its second review round after a revise. Answer proceed to accept it with the remaining findings for a follow-up change, or abandon to drop or split it."
  write_status "$change" "$run" "$outcome"
  record "$change" 'map(if .run == $run then .outcome = "'"$outcome"'" else . end)'
}

# format_findings: the JSON array of findings on stdin as Conventional Comments, one list item each.
format_findings() {
  jq -r '.[] | "- \(.label): \(.finding) Scope: \(.scope), reviewer \(.reviewer).\(if .recommendation != "" then " Recommendation: \(.recommendation)" else "" end)"'
}

op_findings() {
  local change=${1:-} which=${2:-blocking} findings recorded
  check_change "$change"
  case $which in blocking | all) ;; *) die 2 "Give blocking or all, not \"$which\"." ;; esac
  recorded=openspec/changes/$change/egm-review.json
  if [[ -n $(answers) ]]; then
    findings=$(all_findings)
  elif [[ -f $recorded ]]; then
    findings=$(jq -c '.findings // []' "$recorded")
  else
    die 2 "The change $change has no EGM review: neither .awf/status/egm/ nor $recorded." "Run flow-review on the change first."
  fi
  findings=$(jq -c --arg w "$which" '[.[] | select($w == "all" or .severity == "Blocker")]' <<<"$findings")
  [[ $(jq length <<<"$findings") -gt 0 ]] || die 3 "The EGM review of $change has no ${which/all/} finding to resolve."
  format_findings <<<"$findings"
}

operation=${1:-}
shift || true
case $operation in
  root) egm_root ;;
  init) op_init "$@" ;;
  decide) op_decide "$@" ;;
  reviewers) printf '%s\n' "$REVIEWERS" ;;
  brief) op_brief "$@" ;;
  save) op_save "$@" ;;
  report) op_report "$@" ;;
  ask) op_ask "$@" ;;
  decided) op_decided "$@" ;;
  findings) op_findings "$@" ;;
  *) die 2 "Unknown operation \"$operation\"." "Use root, init, decide, reviewers, brief, save, report, ask, decided or findings." ;;
esac
