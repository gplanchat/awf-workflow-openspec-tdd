// flow-review and egm-review.sh: the EGM reviewers run by a fake agent, the report, the question and the resume.
import './test-env.mts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const available = spawnSync('awf', ['--help'], { encoding: 'utf8' }).status === 0;
const PACK = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(PACK, 'scripts', 'egm-review.sh');
const work = mkdtempSync(join(tmpdir(), 'egm-review-'));
after(() => rmSync(work, { recursive: true, force: true }));

// A fake `claude` that logs its prompt and answers with $FAKE_FINDINGS. Each call writes its own file: the
// reviewers run at the same time, and appends to one shared log interleave inside a long prompt.
const FAKE_CLAUDE = `#!/usr/bin/env bash
log="$(dirname "$0")/../claude.log.d"
mkdir -p "$log"
printf '%s\\n---\\n' "$*" > "$(mktemp "$log/XXXXXX")"
[[ -n \${FAKE_SLEEP:-} ]] && sleep "$FAKE_SLEEP"
if [[ -n \${FAKE_STDERR:-} ]]; then printf '%s\\n' "$FAKE_STDERR" >&2; exit 1; fi
if [[ -n \${FAKE_FINDINGS:-} ]]; then printf '%s\\n' "$FAKE_FINDINGS"; else echo '{"findings":[]}'; fi
`;

const BLOCKER = '{"findings":[{"severity":"Blocker","confidence":"verified","evidence":{"path":"openspec/changes/demo/proposal.md","lines":"3","quote":"exports every order of the period"},"failure":"An order of the period is left out of the export.","scope":"proposal.md:1","finding":"The proposal does not say why.","recommendation":"Add the motivation."},{"severity":"Nit","scope":"tasks.md","finding":"Terse task."}]}';

function project(): string {
  const root = mkdtempSync(join(work, 'p-'));
  for (const dir of ['.awf/workflows', '.awf/scripts', '.awf/prompts', 'bin', 'egm/agents', 'openspec/changes/demo/specs/cap']) mkdirSync(join(root, dir), { recursive: true });
  for (const workflow of ['flow-review', 'egm-reviewer']) cpSync(join(PACK, 'workflows', `${workflow}.yaml`), join(root, '.awf', 'workflows', `${workflow}.yaml`));
  cpSync(join(PACK, 'prompts', 'egm-review.md'), join(root, '.awf', 'prompts', 'egm-review.md'));
  cpSync(join(PACK, 'skills', 'egm-reviewer'), join(root, '.awf', 'skills', 'egm-reviewer'), { recursive: true });
  for (const script of ['egm-review.sh', 'commands.sh']) cpSync(join(PACK, 'scripts', script), join(root, '.awf', 'scripts', script));
  writeFileSync(join(root, 'bin', 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  mkdirSync(join(root, 'egm', 'resources', 'document_standards'), { recursive: true });
  for (const persona of ['zoom_out', 'comprehension', 'design_critic', 'structural', 'style', 'implementation_readiness', 'codebase_details']) writeFileSync(join(root, 'egm', 'agents', `${persona}.md`), `---\nname: egm-${persona}\n---\n\nPERSONA ${persona}\n\n# Output Format\n\nPlain language.\n`);
  for (const standard of ['zoom-out-standard', 'feature-spec-standard', 'implementation-readiness-standard']) writeFileSync(join(root, 'egm', 'resources', 'document_standards', `${standard}.md`), `STANDARD ${standard}\n`);
  writeFileSync(join(root, 'openspec/changes/demo/proposal.md'), '# Demo\n\nThe demo change exports every order of the period.\n');
  writeFileSync(join(root, 'openspec/changes/demo/design.md'), '# Design\n');
  writeFileSync(join(root, 'openspec/changes/demo/tasks.md'), '- [ ] 1.1 Do it\n');
  writeFileSync(join(root, 'openspec/changes/demo/specs/cap/spec.md'), '# Spec\n');
  return root;
}

const env = (root: string, extra: Record<string, string> = {}) => ({ ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, EGM_ROOT: join(root, 'egm'), ...extra });

function awf(root: string, args: string[], extra: Record<string, string> = {}, output = 'buffered') {
  const result = spawnSync('awf', [...args, '--output', output], { cwd: root, encoding: 'utf8', env: env(root, extra) });
  const read = (file: string) => (existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : '');
  const log = join(root, 'claude.log.d');
  const prompts = existsSync(log) ? readdirSync(log).sort().map((file) => readFileSync(join(log, file), 'utf8')).join('') : '';
  return { status: result.status, output: `${result.stdout}${result.stderr}`, report: JSON.parse(read('.awf/status/flow-review.json') || 'null') as Record<string, unknown> | null, prompts, review: read('.awf/status/egm/review.md') };
}

const script = (root: string, ...args: string[]) => spawnSync('bash', [SCRIPT, ...args], { cwd: root, encoding: 'utf8', env: env(root) });

// Run mode (NEXUS_AGENT_RUN_ID set): a git project whose change lives on docs/propose-demo, the clone positioned on main.
const RUN = { NEXUS_AGENT_RUN_ID: 'run-1' };
const GIT = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const runScript = (root: string, args: string[], input = '') => spawnSync('bash', [SCRIPT, ...args], { cwd: root, encoding: 'utf8', input, env: env(root, { ...RUN, ...GIT }) });
const git = (root: string, ...args: string[]) => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...GIT } });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};
function runProject(): string {
  const root = project();
  writeFileSync(join(root, '.gitignore'), '.awf/status/\nclaude.log.d/\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'init');
  git(root, 'switch', '-q', '-c', 'docs/propose-demo');
  writeFileSync(join(root, 'openspec/changes/demo/proposal.md'), '# Demo, drafted\n\nThe demo change exports every order of the period.\n');
  git(root, 'commit', '-q', '-am', 'draft');
  git(root, 'switch', '-q', 'main');
  return root;
}
/** Saves the BLOCKER answer for every reviewer, as the save step would. */
function saveAll(root: string): void {
  for (const reviewer of ['zoom-out', 'comprehension', 'design', 'structural', 'style', 'implementation-readiness', 'codebase-details']) assert.equal(runScript(root, ['save', reviewer], BLOCKER).status, 0);
}

test('run mode: init moves the clone to docs/propose-<change>, and creates no branch when it does not exist', () => {
  const root = runProject();
  assert.equal(runScript(root, ['init', 'demo']).status, 0);
  assert.equal(git(root, 'branch', '--show-current'), 'docs/propose-demo');

  git(root, 'switch', '-q', 'main');
  git(root, 'branch', '-q', '-D', 'docs/propose-demo');
  rmSync(join(root, 'openspec/changes/demo/proposal.md'));
  git(root, 'commit', '-q', '-am', 'no change on main');
  assert.equal(runScript(root, ['init', 'demo']).status, 2);
  assert.equal(git(root, 'branch', '--list', 'docs/propose-*'), '');
});

test('run mode: report commits egm-review.md and egm-review.json alone on the proposal branch, with the findings and their labels', () => {
  const root = runProject();
  const mainBefore = git(root, 'rev-parse', 'main');
  assert.equal(runScript(root, ['init', 'demo']).status, 0);
  saveAll(root);
  writeFileSync(join(root, 'untracked.txt'), 'not committed\n');
  assert.equal(runScript(root, ['report', 'demo', 'run-1']).status, 10);

  assert.equal(git(root, 'log', '-1', '--format=%s'), 'docs(demo): record the EGM review of change demo');
  assert.deepEqual(git(root, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort(), ['openspec/changes/demo/egm-review.json', 'openspec/changes/demo/egm-review.md']);
  const recorded = JSON.parse(readFileSync(join(root, 'openspec/changes/demo/egm-review.json'), 'utf8'));
  assert.equal(recorded.status, 'waiting');
  assert.equal(recorded.blockers, 7);
  assert.equal(recorded.report, 'openspec/changes/demo/egm-review.md');
  assert.deepEqual(recorded.findings[0], { reviewer: 'zoom-out', severity: 'Blocker', label: 'issue (blocking)', scope: 'proposal.md:1', finding: 'The proposal does not say why.', recommendation: 'Add the motivation.' });
  assert.equal(recorded.findings[1].label, 'nitpick (non-blocking)');
  assert.equal(git(root, 'rev-parse', 'main'), mainBefore, 'main is not touched');
});

test('run mode: decided in a fresh clone on main records the decision on the proposal branch, and main stays unchanged', () => {
  const root = runProject();
  assert.equal(runScript(root, ['init', 'demo']).status, 0);
  saveAll(root);
  runScript(root, ['report', 'demo', 'run-1']);
  git(root, 'switch', '-q', 'main');
  rmSync(join(root, '.awf/status'), { recursive: true, force: true });
  const mainBefore = git(root, 'rev-parse', 'main');

  assert.equal(runScript(root, ['decided', 'demo', 'run-1', 'revise']).status, 0);
  assert.equal(git(root, 'branch', '--show-current'), 'docs/propose-demo');
  assert.equal(git(root, 'rev-parse', 'main'), mainBefore);
  const recorded = JSON.parse(readFileSync(join(root, 'openspec/changes/demo/egm-review.json'), 'utf8'));
  assert.deepEqual({ status: recorded.status, blockers: recorded.blockers, findings: recorded.findings.length }, { status: 'revise', blockers: 7, findings: 14 });
});

test('run mode: a change reviewed on main is not recorded there, and says why', () => {
  const root = runProject();
  git(root, 'branch', '-q', '-D', 'docs/propose-demo');
  const mainBefore = git(root, 'rev-parse', 'main');
  assert.equal(runScript(root, ['init', 'demo']).status, 0);
  saveAll(root);
  const report = runScript(root, ['report', 'demo', 'run-1']);
  assert.equal(report.status, 10);
  assert.match(report.stderr, /not recorded in the change on main/);
  assert.equal(git(root, 'rev-parse', 'HEAD'), mainBefore);
});

test('findings: the Blockers or all findings as Conventional Comments, from .awf/status/egm/ or the recorded review; exit 2 without a review, 3 without a match', () => {
  const root = runProject();
  assert.equal(script(root, 'findings', 'demo', 'blocking').status, 2);
  assert.equal(runScript(root, ['init', 'demo']).status, 0);
  saveAll(root);
  const blocking = script(root, 'findings', 'demo', 'blocking');
  assert.equal(blocking.status, 0, blocking.stderr);
  assert.equal(blocking.stdout.split('\n')[0], '- issue (blocking): The proposal does not say why. Scope: proposal.md:1, reviewer zoom-out. Recommendation: Add the motivation.');
  assert.equal(blocking.stdout.trim().split('\n').length, 7);
  assert.equal(script(root, 'findings', 'demo', 'all').stdout.trim().split('\n').length, 14);

  runScript(root, ['report', 'demo', 'run-1']);
  rmSync(join(root, '.awf/status'), { recursive: true, force: true });
  assert.equal(script(root, 'findings', 'demo', 'blocking').stdout.trim().split('\n').length, 7, 'read from egm-review.json');
  writeFileSync(join(root, 'openspec/changes/demo/egm-review.json'), JSON.stringify({ findings: [{ reviewer: 'style', severity: 'Nit', label: 'nitpick (non-blocking)', scope: 'x', finding: 'y', recommendation: '' }] }));
  assert.equal(script(root, 'findings', 'demo', 'blocking').status, 3);
});

test('flow-review: seven reviewers with read-only tools, no Blocker, status clean', { skip: !available }, () => {
  const root = project();
  const run = awf(root, ['run', 'flow-review', '--input', 'change=demo']);

  assert.equal(run.status, 0, run.output);
  assert.equal(run.prompts.split('\n---\n').filter((p) => p.trim() !== '').length, 7);
  assert.equal(run.prompts.match(/--allowedTools Read,Grep,Glob/g)?.length, 7);
  assert.match(run.prompts, /<persona>\n\nPERSONA design_critic\n/);
  assert.doesNotMatch(run.prompts, /name: egm-/, 'the front matter of the persona is left out');
  assert.match(run.prompts, /<target_standard>\nSTANDARD implementation-readiness-standard\n<\/target_standard>/);
  assert.equal(run.prompts.match(/The Output Format of the persona does not apply/g)?.length, 7);
  assert.equal(run.report?.commit, '', 'outside a git repository, no commit is recorded');
  assert.deepEqual({ status: run.report?.status, blockers: run.report?.blockers }, { status: 'clean', blockers: 0 });
});

test('flow-review: the seven reviewers run at the same time', { skip: !available }, () => {
  const start = Date.now();
  const run = awf(project(), ['run', 'flow-review', '--input', 'change=demo'], { FAKE_SLEEP: '2' });

  assert.equal(run.status, 0, run.output);
  assert.ok(Date.now() - start < 10_000, `seven reviewers of 2 s each took ${Date.now() - start} ms`);
});

test('report fails with code 30, and writes no report, when a reviewer left no .json', () => {
  const root = project();
  assert.equal(script(root, 'init', 'demo').status, 0);
  for (const reviewer of ['zoom-out', 'comprehension', 'design', 'structural', 'style', 'implementation-readiness']) {
    assert.equal(spawnSync('bash', [SCRIPT, 'save', reviewer], { cwd: root, encoding: 'utf8', input: '{"findings":[]}', env: env(root) }).status, 0);
  }
  const report = script(root, 'report', 'demo', 'run-1');

  assert.equal(report.status, 30);
  assert.match(report.stderr, /1 EGM reviewer\(s\) gave no findings.*\n- codebase-details: no \.awf\/status\/egm\/codebase-details\.err/);
  assert.equal(existsSync(join(root, '.awf/status/flow-review.json')), false);
});

test('flow-review: a Blocker stops the run in "waiting" with the question, and the answer resumes it from check', { skip: !available }, () => {
  const root = project();
  const first = awf(root, ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: BLOCKER });

  assert.notEqual(first.status, 0);
  assert.match(first.output, /To answer: .*awf resume \S+ --from check --input egm_decision=<answer>/);
  assert.equal(first.report?.status, 'waiting');
  assert.equal(first.report?.blockers, 7);
  assert.match(first.review, /## Blocker\n\n- \*\*issue \(blocking\):\*\* The proposal does not say why\.\n {2}Scope: `proposal\.md:1`, reviewer zoom-out\.\n {2}Recommendation: Add the motivation\./);
  rmSync(join(root, 'claude.log.d'), { recursive: true });

  const resumed = awf(root, ['resume', String(first.report?.run), '--from', 'check', '--input', 'egm_decision=proceed']);
  assert.equal(resumed.status, 0, resumed.output);
  assert.equal(resumed.report?.status, 'accepted');
  assert.equal(resumed.prompts, '', 'no reviewer runs again on resume');
});

test('flow-review: in the default silent output, "waiting" still prints the question and the resume line', { skip: !available }, () => {
  const run = awf(project(), ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: BLOCKER }, 'silent');

  assert.equal(run.status, 3);
  assert.match(run.output, /Question \(decision\): The EGM review of demo found 7 blocking issue/);
  assert.match(run.output, /To answer: awf resume \S+ --from check --input egm_decision=<answer>/);
});

test('flow-review: "revise" ends in "declined" and records the decision', { skip: !available }, () => {
  const root = project();
  const first = awf(root, ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: BLOCKER });
  const resumed = awf(root, ['resume', String(first.report?.run), '--from', 'check', '--input', 'egm_decision=revise']);

  assert.notEqual(resumed.status, 0);
  assert.match(resumed.output, /terminal failure state: declined/);
  assert.equal(resumed.report?.status, 'revise');
});

test('flow-review: a reviewer answer that is not a findings object fails the run', { skip: !available }, () => {
  const run = awf(project(), ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: '{"verdict":"fine"}' });

  assert.notEqual(run.status, 0);
  assert.match(run.output, /returned no valid findings/);
});

test('flow-review: a reviewer answer with text around the JSON object is saved', { skip: !available }, () => {
  const root = project();
  const run = awf(root, ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: `I read the plan and the code.\n\n${BLOCKER}\n\nThat is all.` });

  assert.equal(run.report?.blockers, 7, run.output);
  assert.deepEqual(JSON.parse(readFileSync(join(root, '.awf/status/egm/codebase-details.json'), 'utf8')), JSON.parse(BLOCKER));

  const fenced = awf(project(), ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: `Here is my review.\n\n\`\`\`json\n${BLOCKER}\n\`\`\`` });
  assert.equal(fenced.report?.blockers, 7, fenced.output);
});

test('flow-review: a failed reviewer leaves its error in <reviewer>.err and names that file', { skip: !available }, () => {
  const root = project();
  const run = awf(root, ['run', 'flow-review', '--input', 'change=demo'], { FAKE_STDERR: 'Prompt is too long' }, 'silent');
  const err = join(root, '.awf/status/egm/zoom-out.err');

  assert.notEqual(run.status, 0);
  assert.match(run.output, /\.awf\/status\/egm\/zoom-out\.err/);
  assert.ok(existsSync(err), run.output);
  assert.match(readFileSync(err, 'utf8'), /^status: failed\n/, 'awf passes on neither the stderr nor the exit code of an agent step: the status marks the failure');
});

test('egm-review.sh save: an answer that is not a findings object goes to <reviewer>.err, not to <reviewer>.json', () => {
  const root = project();
  const run = spawnSync('bash', [SCRIPT, 'save', 'style', 'completed'], { cwd: root, encoding: 'utf8', input: 'I could not finish the review.\n', env: env(root) });

  assert.equal(run.status, 30);
  assert.match(run.stderr, /\.awf\/status\/egm\/style\.err/);
  assert.ok(!existsSync(join(root, '.awf/status/egm/style.json')));
  assert.match(readFileSync(join(root, '.awf/status/egm/style.err'), 'utf8'), /I could not finish the review\./);
});

test('egm-review.sh init: exit 2 without EGM, naming how to install it', () => {
  const root = project();
  const run = spawnSync('bash', [SCRIPT, 'init', 'demo'], { cwd: root, encoding: 'utf8', env: { ...process.env, EGM_ROOT: join(root, 'absent') } });

  assert.equal(run.status, 2);
  assert.match(run.stderr, /claude plugin install egm@egm/);
});

test('egm-review.sh init: exit 2 for a change that is not here', () => {
  assert.equal(script(project(), 'init', 'other').status, 2);
  assert.equal(script(project(), 'init', 'Bad_Name').status, 2);
});

test('egm-review.sh decide: only none, proceed, revise and abandon', () => {
  const root = project();
  for (const decision of ['none', 'proceed', 'revise', 'abandon']) assert.equal(script(root, 'decide', decision).stdout, decision);
  assert.equal(script(root, 'decide', 'maybe').status, 2);
});

test('egm-review.sh brief: the feature reviewers do not read tasks.md, the plan reviewers do', () => {
  const root = project();
  const design = script(root, 'brief', 'demo', 'design').stdout;
  const plan = script(root, 'brief', 'demo', 'implementation-readiness').stdout;

  assert.match(design, /proposal\.md/);
  assert.match(design, /specs\/cap\/spec\.md/);
  assert.doesNotMatch(design, /- .*tasks\.md/);
  assert.match(plan, /- openspec\/changes\/demo\/tasks\.md/);
  assert.match(plan, /design\.md \(context only\)/);
  assert.equal(script(root, 'brief', 'demo', 'unknown').status, 2);
});

test('The prompt describes the evidence', () => {
  const root = project();
  const brief = script(root, 'brief', 'demo', 'design').stdout;
  const prompt = readFileSync(join(PACK, 'prompts', 'egm-review.md'), 'utf8');

  for (const field of ['confidence', 'evidence', 'failure']) assert.match(brief, new RegExp(`\\b${field}\\b`), `brief lacks ${field}`);
  for (const word of ['confidence', 'verified', 'inferred', 'unsourced', 'evidence', 'path', 'lines', 'quote', '20 characters']) assert.match(prompt, new RegExp(`\\b${word}\\b`), `prompt lacks ${word}`);
  assert.match(prompt, /Blocker[^\n]*\bfailure\b|\bfailure\b[^\n]*Blocker/, 'prompt does not tie failure to a Blocker');
});

// The checks of save: one finding saved for zoom-out, read back from .awf/status/egm/zoom-out.json.
type Finding = Record<string, unknown>;
const QUOTE = 'exports every order of the period';
const PROPOSAL = 'openspec/changes/demo/proposal.md';
const verifiedBlocker = (evidence: unknown, extra: Finding = {}): Finding => ({ severity: 'Blocker', confidence: 'verified', evidence, failure: 'An order of the period is left out of the export.', scope: 'proposal.md:3', finding: 'The export misses orders.', recommendation: 'Name the orders.', ...extra });
function saveOne(root: string, finding: Finding) {
  const result = spawnSync('bash', [SCRIPT, 'save', 'zoom-out'], { cwd: root, encoding: 'utf8', input: JSON.stringify({ findings: [finding] }), env: env(root) });
  const file = join(root, '.awf/status/egm/zoom-out.json');
  const stored = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')).findings[0] as Finding) : null;
  return { status: result.status, stderr: result.stderr, stored };
}
const downgraded = (given: Finding, reason: string): Finding => ({ ...given, severity: 'Major', downgraded: { from: 'Blocker', reason } });

test('The quote is found at other lines', () => {
  const given = verifiedBlocker({ path: PROPOSAL, lines: '10', quote: QUOTE });
  const run = saveOne(project(), given);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stored, given);
});

test('White space differs', () => {
  const root = project();
  writeFileSync(join(root, 'openspec/changes/demo/design.md'), '# Design\n\nThe design exports every\norder of  the period.\n');
  const given = verifiedBlocker({ path: 'openspec/changes/demo/design.md', lines: '3-4', quote: 'exports  every order\tof the\nperiod' });
  assert.deepEqual(saveOne(root, given).stored, given);
});

test('A quote that starts with a task box', () => {
  const root = project();
  writeFileSync(join(root, 'openspec/changes/demo/tasks.md'), '- [ ] 1.1 Export every order of the period\n');
  const given = verifiedBlocker({ path: 'openspec/changes/demo/tasks.md', lines: '1', quote: '- [ ] 1.1 Export every order of the period' });
  assert.deepEqual(saveOne(root, given).stored, given);
});

test('A quote with Markdown markup', () => {
  const root = project();
  writeFileSync(join(root, 'openspec/changes/demo/design.md'), '# Design\n\nThe design exports **every** order of the `period`.\n');
  const given = verifiedBlocker({ path: 'openspec/changes/demo/design.md', lines: '3', quote: QUOTE });
  assert.deepEqual(saveOne(root, given).stored, given);
});

test('The quote is not in the file', () => {
  const given = verifiedBlocker({ path: PROPOSAL, lines: '3', quote: 'imports every invoice of the quarter' });
  const run = saveOne(project(), given);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stored, downgraded(given, 'quote not found'));
});

test('The file does not exist', () => {
  const given = verifiedBlocker({ path: 'openspec/changes/demo/absent.md', lines: '3', quote: QUOTE });
  const run = saveOne(project(), given);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stored, downgraded(given, 'quote not found'));
});

test('A path that leaves the repository', () => {
  const root = project();
  writeFileSync(join(root, '..', 'outside.md'), `The outside file ${QUOTE}.\n`);
  const given = verifiedBlocker({ path: '../outside.md', lines: '1', quote: QUOTE });
  const run = saveOne(root, given);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stored, downgraded(given, 'quote not found'));
});

test('A quote taken from the recorded review', () => {
  const root = project();
  writeFileSync(join(root, 'openspec/changes/demo/egm-review.md'), `# EGM review\n\nThe change ${QUOTE}.\n`);
  const given = verifiedBlocker({ path: 'openspec/changes/demo/egm-review.md', lines: '3', quote: QUOTE });
  const run = saveOne(root, given);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stored, downgraded(given, 'quote not found'));
});

test('Evidence that is not an object', () => {
  const given = verifiedBlocker('see the proposal');
  const run = saveOne(project(), given);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stored, downgraded(given, 'quote not found'));
});

test('The quote is too short', () => {
  const quote = 'exports every order';
  assert.equal(quote.length, 19);
  const given = verifiedBlocker({ path: PROPOSAL, lines: '3', quote });
  assert.deepEqual(saveOne(project(), given).stored, downgraded(given, 'quote too short'));
});

test('An inferred Blocker', () => {
  const given = verifiedBlocker({ path: PROPOSAL }, { confidence: 'inferred' });
  assert.deepEqual(saveOne(project(), given).stored, downgraded(given, 'no verified evidence'));
});

test('A Blocker with an unknown confidence', () => {
  const given = verifiedBlocker({ path: PROPOSAL, lines: '3', quote: QUOTE }, { confidence: 'high' });
  assert.deepEqual(saveOne(project(), given).stored, downgraded(given, 'no verified evidence'));
});

test('A Blocker in the old shape', () => {
  const given: Finding = { severity: 'Blocker', scope: 'proposal.md:1', finding: 'The proposal does not say why.', recommendation: 'Add the motivation.' };
  assert.deepEqual(saveOne(project(), given).stored, downgraded(given, 'no verified evidence'));
});

test('A verified Blocker without failure', () => {
  const { failure, ...given } = verifiedBlocker({ path: PROPOSAL, lines: '3', quote: QUOTE });
  void failure;
  assert.deepEqual(saveOne(project(), given).stored, downgraded(given, 'no failure case'));
});

test('A verified Major whose quote is absent', () => {
  const { failure, ...rest } = verifiedBlocker({ path: PROPOSAL, lines: '3', quote: 'imports every invoice of the quarter' });
  void failure;
  const given = { ...rest, severity: 'Major' };
  assert.deepEqual(saveOne(project(), given).stored, { ...given, confidence: 'inferred' });
});

test('An unsourced Blocker', () => {
  const given = verifiedBlocker('No direct evidence found', { confidence: 'unsourced' });
  assert.deepEqual(saveOne(project(), given).stored, { ...given, severity: 'Lead', lead: { from: 'Blocker' } });
});

test('A Major without confidence', () => {
  const given: Finding = { severity: 'Major', scope: 'design.md', finding: 'The design is vague.', recommendation: 'Be precise.' };
  assert.deepEqual(saveOne(project(), given).stored, given);
});

// The report on stored findings: zoom-out answers with the given findings, the six other reviewers with none.
const REVIEWER_NAMES = ['zoom-out', 'comprehension', 'design', 'structural', 'style', 'implementation-readiness', 'codebase-details'];
function reportOn(root: string, findings: Finding[]) {
  for (const reviewer of REVIEWER_NAMES) {
    const input = JSON.stringify({ findings: reviewer === 'zoom-out' ? findings : [] });
    const saved = spawnSync('bash', [SCRIPT, 'save', reviewer], { cwd: root, encoding: 'utf8', input, env: env(root) });
    assert.equal(saved.status, 0, saved.stderr);
  }
  const run = script(root, 'report', 'demo', 'run-1');
  const status = existsSync(join(root, '.awf/status/flow-review.json')) ? (JSON.parse(readFileSync(join(root, '.awf/status/flow-review.json'), 'utf8')) as Record<string, unknown>) : null;
  const review = existsSync(join(root, '.awf/status/egm/review.md')) ? readFileSync(join(root, '.awf/status/egm/review.md'), 'utf8') : '';
  return { status: run.status, stderr: run.stderr, report: status, review };
}
const lead = (finding: string): Finding => ({ ...verifiedBlocker('No direct evidence found', { confidence: 'unsourced' }), finding });

test('A report with a lead and a downgrade', () => {
  const absent = verifiedBlocker({ path: PROPOSAL, lines: '3', quote: 'imports every invoice of the quarter' }, { finding: 'The export misses invoices.' });
  const run = reportOn(project(), [lead('The export may miss refunds.'), absent]);

  assert.equal(run.status, 0, run.stderr);
  const nit = run.review.indexOf('\n## Nit\n');
  const leads = run.review.indexOf('\n## Leads\n');
  assert.ok(nit >= 0 && leads > nit, `no section Leads after Nit in:\n${run.review}`);
  assert.match(run.review.slice(leads), /- \*\*note \(lead\):\*\* The export may miss refunds\./);
  assert.match(run.review, /- \*\*issue \(non-blocking\):\*\* The export misses invoices\.\n {2}Scope: `proposal\.md:3`, reviewer zoom-out\. Downgraded from Blocker: quote not found\./);
});

test('Leads stay out of the counts', () => {
  const inferred = verifiedBlocker({ path: PROPOSAL }, { confidence: 'inferred' });
  const run = reportOn(project(), [verifiedBlocker({ path: PROPOSAL, lines: '3', quote: QUOTE }), lead('First lead.'), lead('Second lead.'), inferred]);

  assert.equal(run.status, 10, run.stderr);
  assert.match(run.review, /Blockers: 1, Majors: 1, Nits: 0\./);
  assert.deepEqual(
    { blockers: run.report?.blockers, majors: run.report?.majors, leads: run.report?.leads, downgraded: run.report?.downgraded, round: run.report?.round, status: run.report?.status },
    { blockers: 1, majors: 1, leads: 2, downgraded: 1, round: 1, status: 'waiting' },
  );
});

test('Every Blocker downgraded', () => {
  const inferred = verifiedBlocker({ path: PROPOSAL }, { confidence: 'inferred' });
  const run = reportOn(project(), [inferred, { ...inferred, finding: 'A second Blocker.' }]);

  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(
    { blockers: run.report?.blockers, majors: run.report?.majors, downgraded: run.report?.downgraded, leads: run.report?.leads, status: run.report?.status },
    { blockers: 0, majors: 2, downgraded: 2, leads: 0, status: 'clean' },
  );
});

test('A lead marked Blocker by its reviewer', () => {
  const root = project();
  assert.equal(reportOn(root, [lead('The export may miss refunds.')]).status, 0);

  const blocking = script(root, 'findings', 'demo', 'blocking');
  assert.equal(blocking.status, 3, blocking.stdout);
  const all = script(root, 'findings', 'demo', 'all');
  assert.equal(all.status, 0, all.stderr);
  assert.equal(all.stdout, '- note (lead): The export may miss refunds. Scope: proposal.md:3, reviewer zoom-out. Recommendation: Name the orders.\n');
});

// Where the review is recorded, and the history of its rounds in egm-review.json.
const RECORDED = ['openspec/changes/demo/egm-review.json', 'openspec/changes/demo/egm-review.md'];
const recordedIn = (root: string) => RECORDED.filter((file) => existsSync(join(root, file)));
const readRecorded = (root: string) => JSON.parse(readFileSync(join(root, RECORDED[0]), 'utf8')) as { rounds?: Finding[] };
const BLOCKING = () => [verifiedBlocker({ path: PROPOSAL, lines: '3', quote: QUOTE })];

test('Outside a git work tree, report writes nothing in the change', () => {
  const root = project();
  assert.equal(reportOn(root, BLOCKING()).status, 10);
  assert.deepEqual(recordedIn(root), []);
});

test('A local run in the worktree of the change', () => {
  const root = runProject();
  git(root, 'switch', '-q', 'docs/propose-demo');
  const head = git(root, 'rev-parse', 'HEAD');

  const run = reportOn(root, BLOCKING());
  assert.equal(run.status, 10, run.stderr);
  assert.deepEqual(recordedIn(root), RECORDED);
  assert.equal(git(root, 'rev-parse', 'HEAD'), head, 'HEAD does not move');
  assert.equal(git(root, 'branch', '--show-current'), 'docs/propose-demo');
});

test('A Susan run', () => {
  const root = runProject();
  assert.equal(runScript(root, ['init', 'demo']).status, 0);
  saveAll(root);
  assert.equal(runScript(root, ['report', 'demo', 'run-1']).status, 10);

  assert.deepEqual(git(root, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort(), RECORDED);
  assert.equal(git(root, 'log', '-1', '--format=%s', 'HEAD~1'), 'draft');
  const status = JSON.parse(readFileSync(join(root, '.awf/status/flow-review.json'), 'utf8'));
  assert.deepEqual(readRecorded(root).rounds, [{ round: 1, commit: status.commit, run: 'run-1', outcome: 'waiting' }]);
});

test('The base branch', () => {
  for (const susan of [false, true]) {
    const root = runProject();
    const head = git(root, 'rev-parse', 'HEAD');
    for (const reviewer of REVIEWER_NAMES) assert.equal(runScript(root, ['save', reviewer], '{"findings":[]}').status, 0);
    const run = susan ? runScript(root, ['report', 'demo', 'run-1']) : script(root, 'report', 'demo', 'run-1');
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(recordedIn(root), [], `files written on main, Susan run: ${susan}`);
    assert.equal(git(root, 'rev-parse', 'HEAD'), head);
  }
});

test('A round answered revise', () => {
  const root = runProject();
  git(root, 'switch', '-q', 'docs/propose-demo');
  assert.equal(reportOn(root, BLOCKING()).status, 10);
  const decided = script(root, 'decided', 'demo', 'run-1', 'revise');
  assert.equal(decided.status, 0, decided.stderr);

  const status = JSON.parse(readFileSync(join(root, '.awf/status/flow-review.json'), 'utf8'));
  assert.equal(status.commit, git(root, 'rev-parse', 'HEAD'));
  assert.deepEqual(readRecorded(root).rounds, [{ round: 1, commit: status.commit, run: 'run-1', outcome: 'revise' }]);
});

test('A rewrite keeps the history', () => {
  const root = runProject();
  git(root, 'switch', '-q', 'docs/propose-demo');
  const history = [
    { round: 1, commit: 'a'.repeat(40), run: 'r1', outcome: 'revise' },
    { round: 2, commit: 'b'.repeat(40), run: 'r2', outcome: 'accepted' },
  ];
  writeFileSync(join(root, RECORDED[0]), JSON.stringify({ status: 'accepted', findings: [], rounds: history }));

  const run = reportOn(root, BLOCKING());
  assert.equal(run.status, 10, run.stderr);
  assert.deepEqual(readRecorded(root).rounds, [...history, { round: run.report?.round, commit: run.report?.commit, run: 'run-1', outcome: 'waiting' }]);
});

// The round that init starts, from the last entry of rounds in egm-review.json.
const ROUND = '.awf/status/egm/round';
/** A runProject() on `branch`, with egm-review.json holding `rounds` (no file for undefined, no field for null). */
function roundsProject(branch: string, rounds?: Finding[] | null): string {
  const root = runProject();
  if (branch !== 'main') git(root, 'switch', '-q', branch);
  if (rounds !== undefined) writeFileSync(join(root, RECORDED[0]), JSON.stringify({ status: 'waiting', findings: [], ...(rounds === null ? {} : { rounds }) }));
  return root;
}
const entry = (round: number, run: string, outcome: string): Finding => ({ round, commit: 'a'.repeat(40), run, outcome });
function initRound(root: string): string {
  const run = script(root, 'init', 'demo');
  assert.equal(run.status, 0, run.stderr);
  assert.ok(existsSync(join(root, ROUND)), `init writes no ${ROUND}`);
  return readFileSync(join(root, ROUND), 'utf8').trim();
}

test('After a revise', () => {
  assert.equal(initRound(roundsProject('docs/propose-demo', [entry(1, 'r1', 'revise')])), '2');
});

test('After a clean or accepted round', () => {
  for (const outcome of ['clean', 'accepted']) {
    assert.equal(initRound(roundsProject('docs/propose-demo', [entry(1, 'r0', 'revise'), entry(2, 'r1', outcome)])), '1', outcome);
  }
});

test('Without history', () => {
  for (const rounds of [undefined, null]) {
    assert.equal(initRound(roundsProject('docs/propose-demo', rounds)), '1', rounds === undefined ? 'no file' : 'no rounds');
  }
});

test('A new run on a waiting round', () => {
  const root = roundsProject('docs/propose-demo', [entry(1, 'r1', 'waiting')]);
  mkdirSync(join(root, '.awf/status/egm'), { recursive: true });
  writeFileSync(join(root, '.awf/status/egm/zoom-out.json'), '{"findings":[]}');
  writeFileSync(join(root, ROUND), '1\n');

  const run = script(root, 'init', 'demo');
  assert.equal(run.status, 4, run.stderr);
  assert.match(run.stderr, /awf resume r1 --from check --input egm_decision=/);
  assert.match(run.stderr, /delete rounds from openspec\/changes\/demo\/egm-review\.json/);
  assert.deepEqual(readdirSync(join(root, '.awf/status/egm')).sort(), ['round', 'zoom-out.json']);
});

test('On the base branch', () => {
  for (const outcome of ['revise', 'waiting']) {
    const root = roundsProject('main', [entry(1, 'r1', outcome)]);
    assert.equal(initRound(root), '1', outcome);
  }
});

test('egm-review.sh root: the highest installed version of the plugin cache', () => {
  const root = project();
  for (const version of ['0.1.0', '0.10.0', '0.9.2']) mkdirSync(join(root, 'cfg', 'plugins', 'cache', 'egm', 'egm', version, 'agents'), { recursive: true });
  const run = spawnSync('bash', [SCRIPT, 'root'], { cwd: root, encoding: 'utf8', env: { ...process.env, EGM_ROOT: '', CLAUDE_CONFIG_DIR: join(root, 'cfg') } });

  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout.trim(), /\/0\.10\.0$/);
});

// The brief of round 2: the findings of round 1 from egm-review.json, the rule, and the diff since the commit of round 1.
const RULE = 'A finding that round 1 raised and the fixes addressed is not raised again, unless the fix itself is wrong.';
const ROUND_1_FINDING = { reviewer: 'zoom-out', severity: 'Blocker', label: 'issue (blocking)', scope: 'proposal.md:1', finding: 'The proposal does not say why.', recommendation: 'Add the motivation.' };
const ROUND_1_LINE = '- issue (blocking): The proposal does not say why. Scope: proposal.md:1, reviewer zoom-out. Recommendation: Add the motivation.';
const FIX = 'The export reads the state of an order at the end of the period.';
const NO_DIFF = 'The commit of round 1 is not in this clone: no diff.';
/** A runProject() on docs/propose-demo whose round 1 was answered revise at `commit` (HEAD when absent), with an uncommitted edit of design.md and the round written by init. */
function briefProject(round: string, commit?: string): string {
  const root = runProject();
  git(root, 'switch', '-q', 'docs/propose-demo');
  const rounds = [{ round: 1, commit: commit ?? git(root, 'rev-parse', 'HEAD'), run: 'r1', outcome: 'revise' }];
  writeFileSync(join(root, RECORDED[0]), JSON.stringify({ status: 'revise', findings: [ROUND_1_FINDING], rounds }));
  writeFileSync(join(root, RECORDED[1]), `# EGM review\n\n${ROUND_1_LINE}\n`);
  writeFileSync(join(root, 'openspec/changes/demo/design.md'), `# Design\n\n${FIX}\n`);
  mkdirSync(join(root, '.awf/status/egm'), { recursive: true });
  writeFileSync(join(root, ROUND), `${round}\n`);
  return root;
}
function briefOf(root: string): string {
  const run = script(root, 'brief', 'demo', 'design');
  assert.equal(run.status, 0, run.stderr);
  return run.stdout;
}

test('Round 2 with uncommitted fixes', () => {
  const brief = briefOf(briefProject('2'));

  assert.match(brief, /\nFindings of round 1\n/);
  assert.ok(brief.includes(ROUND_1_LINE), `no finding of round 1 in:\n${brief}`);
  assert.ok(brief.includes(RULE), `no rule in:\n${brief}`);
  assert.match(brief, /\nChanges since round 1\n/);
  assert.match(brief, /^```/m, 'the diff is in a fenced block');
  assert.ok(brief.includes(`+${FIX}`), `no uncommitted edit of design.md in:\n${brief}`);
  assert.doesNotMatch(brief, /egm-review\.(json|md)/);
});

test('The answers of the current round stay out', () => {
  const root = briefProject('2');
  writeFileSync(join(root, '.awf/status/egm/zoom-out.json'), JSON.stringify({ findings: [{ severity: 'Blocker', scope: 'design.md:3', finding: 'A finding of the current round.', recommendation: 'Leave it out.' }] }));
  const brief = briefOf(root);

  assert.ok(brief.includes(ROUND_1_LINE), `no finding of round 1 in:\n${brief}`);
  assert.doesNotMatch(brief, /A finding of the current round\./);
});

test('Round 1', () => {
  const brief = briefOf(briefProject('1'));

  assert.doesNotMatch(brief, /Findings of round 1/);
  assert.doesNotMatch(brief, /Changes since round 1/);
  assert.ok(!brief.includes(ROUND_1_LINE));
  assert.ok(!brief.includes(FIX));
});

test('brief of round 2: a commit of round 1 that is not in the clone gives the sentence and no diff', () => {
  const brief = briefOf(briefProject('2', 'f'.repeat(40)));

  assert.ok(brief.includes(ROUND_1_LINE), `no finding of round 1 in:\n${brief}`);
  assert.ok(brief.includes(NO_DIFF), `no sentence in:\n${brief}`);
  assert.doesNotMatch(brief, /^```/m);
  assert.ok(!brief.includes(FIX));
});

test('findings all prints the same lines as before, and the brief of round 2 the same lines', () => {
  const root = briefProject('2');
  const nit = { reviewer: 'style', severity: 'Nit', label: 'nitpick (non-blocking)', scope: 'tasks.md', finding: 'Terse task.', recommendation: '' };
  writeFileSync(join(root, RECORDED[0]), JSON.stringify({ status: 'revise', findings: [ROUND_1_FINDING, nit], rounds: [{ round: 1, commit: git(root, 'rev-parse', 'HEAD'), run: 'r1', outcome: 'revise' }] }));
  const lines = [ROUND_1_LINE, '- nitpick (non-blocking): Terse task. Scope: tasks.md, reviewer style.'];

  const all = script(root, 'findings', 'demo', 'all');
  assert.equal(all.status, 0, all.stderr);
  assert.equal(all.stdout, `${lines.join('\n')}\n`);
  assert.ok(briefOf(root).includes(`${lines.join('\n')}\n`), 'the brief prints the lines of findings all');
});

// The answers of round 2, and a resume of a round that is no longer the last one.
/** A roundsProject() on docs/propose-demo with .awf/status/egm/round holding `round` (no file for undefined). */
function answerProject(rounds: Finding[], round?: string): string {
  const root = roundsProject('docs/propose-demo', rounds);
  mkdirSync(join(root, '.awf/status/egm'), { recursive: true });
  if (round !== undefined) writeFileSync(join(root, ROUND), `${round}\n`);
  return root;
}

test('The question of round 2', () => {
  const root = answerProject([entry(1, 'r1', 'revise')], '2');
  writeFileSync(join(root, '.awf/status/egm/zoom-out.json'), JSON.stringify({ findings: BLOCKING() }));

  const run = script(root, 'ask', 'demo', 'r2');
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^Options: proceed, abandon$/m);
  assert.doesNotMatch(run.stdout, /recommended/);
});

test('Revise in round 2', () => {
  const root = answerProject([entry(1, 'r1', 'revise'), entry(2, 'r2', 'waiting')], '2');

  const run = script(root, 'decided', 'demo', 'r2', 'revise');
  assert.equal(run.status, 4, run.stderr);
  for (const word of ['demo', 'proceed', 'abandon']) assert.match(run.stderr, new RegExp(`\\b${word}\\b`), word);
  assert.equal(readRecorded(root).rounds?.at(-1)?.outcome, 'waiting');
});

test('Revise in round 2 in a fresh clone: the round comes from the entry of the run', () => {
  const root = answerProject([entry(1, 'r1', 'revise'), entry(2, 'r2', 'waiting')]);

  const run = script(root, 'decided', 'demo', 'r2', 'revise');
  assert.equal(run.status, 4, run.stderr);
  assert.equal(readRecorded(root).rounds?.at(-1)?.outcome, 'waiting');
});

test('A stale resume', () => {
  const root = answerProject([entry(1, 'r1', 'revise'), entry(2, 'r2', 'waiting')], '2');
  const status = join(root, '.awf/status/flow-review.json');
  writeFileSync(status, JSON.stringify({ change: 'demo', run: 'r2', commit: 'a'.repeat(40), round: 2, status: 'waiting' }));
  const before = [readFileSync(status), readFileSync(join(root, RECORDED[0]))];

  const run = script(root, 'decided', 'demo', 'r1', 'proceed');
  assert.equal(run.status, 4, run.stderr);
  assert.deepEqual([readFileSync(status), readFileSync(join(root, RECORDED[0]))], before);
});

// The files that other tools keep in .awf/status/egm/: init leaves them, and the review does not read them.
const EGM = '.awf/status/egm';
const CLASSIFICATION = JSON.stringify({ findings: [{ severity: 'Blocker', scope: 'design.md', finding: 'A finding of the classification.', recommendation: 'Leave it out.', downgraded: { from: 'Blocker', reason: 'classified' } }] });

test('The files of a resolution', () => {
  const root = project();
  mkdirSync(join(root, EGM), { recursive: true });
  for (const file of ['zoom-out.json', 'style.err', 'review.md', 'goldfish_review_report.md', 'approved-fixes.md']) writeFileSync(join(root, EGM, file), `content of ${file}\n`);

  assert.equal(initRound(root), '1');
  assert.deepEqual(readdirSync(join(root, EGM)).sort(), ['approved-fixes.md', 'goldfish_review_report.md', 'round']);
  for (const file of ['goldfish_review_report.md', 'approved-fixes.md']) assert.equal(readFileSync(join(root, EGM, file), 'utf8'), `content of ${file}\n`);
});

test('Another JSON file during a review', () => {
  const root = answerProject([], '1');
  writeFileSync(join(root, EGM, 'classification.json'), CLASSIFICATION);

  const run = reportOn(root, BLOCKING());
  assert.equal(run.status, 10, run.stderr);
  assert.deepEqual({ blockers: run.report?.blockers, downgraded: run.report?.downgraded }, { blockers: 1, downgraded: 0 });
  assert.match(run.review, /Blockers: 1, Majors: 0, Nits: 0\./);
  const recorded = JSON.parse(readFileSync(join(root, RECORDED[0]), 'utf8')) as { blockers: number; findings: Finding[] };
  assert.equal(recorded.blockers, 1);
  assert.deepEqual(recorded.findings.map(({ finding }) => finding), ['The export misses orders.']);
});

test('Another JSON file without a review', () => {
  const root = project();
  mkdirSync(join(root, EGM), { recursive: true });
  writeFileSync(join(root, EGM, 'classification.json'), CLASSIFICATION);

  const run = script(root, 'findings', 'demo', 'all');
  assert.equal(run.status, 2, `${run.stdout}${run.stderr}`);
  assert.match(run.stderr, /has no EGM review/);
});

test('Another JSON file without the answers: decided keeps the findings of the recorded review', () => {
  const root = answerProject([entry(1, 'r1', 'waiting')], '1');
  const recorded = JSON.parse(readFileSync(join(root, RECORDED[0]), 'utf8')) as Record<string, unknown>;
  writeFileSync(join(root, RECORDED[0]), JSON.stringify({ ...recorded, findings: [ROUND_1_FINDING] }));
  writeFileSync(join(root, EGM, 'classification.json'), CLASSIFICATION);

  const run = script(root, 'decided', 'demo', 'r1', 'proceed');
  assert.equal(run.status, 0, run.stderr);
  const after = JSON.parse(readFileSync(join(root, RECORDED[0]), 'utf8')) as Record<string, unknown>;
  assert.deepEqual({ status: after.status, findings: after.findings }, { status: 'accepted', findings: [ROUND_1_FINDING] });
});

// The routes of flow-review run by awf: the terminal states init_stopped and decided_stopped, and rounds across a resume.
const INFERRED = JSON.stringify({ findings: [{ severity: 'Blocker', confidence: 'inferred', evidence: { path: 'openspec/changes/demo/proposal.md' }, scope: 'proposal.md:1', finding: 'The proposal does not say why.', recommendation: 'Add the motivation.' }] });

test('flow-review: every Blocker downgraded by save, the run ends in done with status clean', { skip: !available }, () => {
  const run = awf(project(), ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: INFERRED });

  assert.equal(run.status, 0, run.output);
  assert.deepEqual({ status: run.report?.status, blockers: run.report?.blockers, downgraded: run.report?.downgraded }, { status: 'clean', blockers: 0, downgraded: 7 });
});

test('flow-review: a new run on a waiting round ends in init_stopped with the resume line of that round', { skip: !available }, () => {
  const root = roundsProject('docs/propose-demo', [entry(1, 'r1', 'waiting')]);
  const run = awf(root, ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: BLOCKER });

  assert.equal(run.status, 3, run.output);
  assert.match(run.output, /terminal failure state: init_stopped/);
  assert.match(run.output, /awf resume r1 --from check --input egm_decision=/);
  assert.equal(run.prompts, '', 'no reviewer runs');
});

test('flow-review: a round answered revise leaves one entry of the first run with the outcome revise', { skip: !available }, () => {
  const root = roundsProject('docs/propose-demo');
  const first = awf(root, ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: BLOCKER });
  assert.equal(first.report?.status, 'waiting', first.output);
  const resumed = awf(root, ['resume', String(first.report?.run), '--from', 'check', '--input', 'egm_decision=revise']);

  assert.match(resumed.output, /terminal failure state: declined/);
  const rounds = readRecorded(root).rounds ?? [];
  assert.equal(rounds.length, 1, JSON.stringify(rounds));
  assert.deepEqual({ run: rounds[0]?.run, outcome: rounds[0]?.outcome }, { run: first.report?.run, outcome: 'revise' });
});

test('flow-review: revise in round 2 ends in decided_stopped with the message of decided', { skip: !available }, () => {
  const root = roundsProject('docs/propose-demo', [entry(1, 'r1', 'revise')]);
  const first = awf(root, ['run', 'flow-review', '--input', 'change=demo'], { FAKE_FINDINGS: BLOCKER });
  assert.equal(first.status, 3, first.output);
  assert.equal(first.report?.status, 'waiting');
  assert.equal(first.report?.round, 2);
  const resumed = awf(root, ['resume', String(first.report?.run), '--from', 'check', '--input', 'egm_decision=revise']);

  assert.equal(resumed.status, 3, resumed.output);
  assert.match(resumed.output, /terminal failure state: decided_stopped/);
  assert.match(resumed.output, /The change demo is in its second review round after a revise\. Answer proceed to accept it with the remaining findings for a follow-up change, or abandon to drop or split it\./);
  assert.equal(readRecorded(root).rounds?.at(-1)?.outcome, 'waiting');
});
