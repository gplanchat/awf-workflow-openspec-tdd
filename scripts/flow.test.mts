// flow.sh: unit subcommands, tried on a throwaway git repository. No agent runs.
import './test-env.mts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The tests also run inside an agent step, whose session is not "attended": it is forced here.
// The run mode (NEXUS_AGENT_RUN_ID) is off unless a test sets it, even when the suite itself runs in a Susan run.
// `init` creates commits: the identity makes the tests pass on a machine without one.
const ATTENDED: Record<string, string | undefined> = {
  ...process.env, CLAUDE_CODE_SESSION_ATTENDED: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
};
delete ATTENDED.NEXUS_AGENT_RUN_ID;
const RUN = { NEXUS_AGENT_RUN_ID: 'run-1' };
const FLOW = join(dirname(fileURLToPath(import.meta.url)), 'flow.sh');
const roots: string[] = [];
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

function git(cwd: string, ...args: string[]): string {
  const run = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });
  return run.stdout.trim();
}

// Throwaway repository with an "existing" change on main.
function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'flow-'));
  roots.push(root);
  git(root, 'init', '-q', '-b', 'main');
  mkdirSync(join(root, 'openspec/changes/existing'), { recursive: true });
  writeFileSync(join(root, 'openspec/changes/existing/proposal.md'), '# existing\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'init');
  return root;
}

// Adds to main the language registry, whose checks the pack's merge gate reads, for the `merge` tests.
function withGate(root: string): string {
  mkdirSync(join(root, '.awf'), { recursive: true });
  writeFileSync(join(root, '.awf/languages.yaml'), 'php:\n  dir: api\n  merge_checks:\n    phpstan: \'false\'\n    psalm: \'false\'\n    unit: \'false\'\n    functional: \'false\'\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'gate');
  return root;
}

function flow(root: string, ...args: string[]) {
  const run = spawnSync('bash', [FLOW, ...args], { cwd: root, encoding: 'utf8', env: ATTENDED });
  return { code: run.status, out: run.stdout + run.stderr };
}

test('init exits 2 for a name that is not in kebab-case', () => {
  const root = project();
  const run = flow(root, 'init', 'propose', 'My_Feature');
  assert.equal(run.code, 2);
  assert.match(run.out, /change/);
  assert.match(run.out, /My_Feature/);
  assert.equal(existsSync(join(root, '.worktrees')), false);
});

test('init exits 2 for an unknown command', () => {
  assert.equal(flow(project(), 'init', 'dance', 'feat-my-feature').code, 2);
});

test('init propose exits 2 for an existing change and points to /flow:update', () => {
  const run = flow(project(), 'init', 'propose', 'existing');
  assert.equal(run.code, 2);
  assert.match(run.out, /\/flow:update/);
});

test('init update exits 2 for an unknown change and lists the available changes', () => {
  const run = flow(project(), 'init', 'update', 'unknown');
  assert.equal(run.code, 2);
  assert.match(run.out, /existing/);
});

test('init sync exits 2 for an unknown change', () => {
  assert.equal(flow(project(), 'init', 'sync', 'unknown').code, 2);
});

test('init propose creates the worktree on branch docs/propose-<change>', () => {
  const root = project();
  const run = flow(root, 'init', 'propose', 'feat-my-feature');
  assert.equal(run.code, 0, run.out);
  assert.ok(existsSync(join(root, '.worktrees/propose-feat-my-feature/.git')));
  assert.equal(git(join(root, '.worktrees/propose-feat-my-feature'), 'branch', '--show-current'), 'docs/propose-feat-my-feature');
});

// awf 0.11.9 exits 3 for every failure and shows no step output by default: the message of the terminal state carries the line.
test('flow-propose and flow-apply creating the worktree end with the line to run again, in awf\'s default silent output', { skip: spawnSync('awf', ['--help']).status !== 0 }, () => {
  const PACK = join(dirname(FLOW), '..');
  for (const [workflow, tree] of [['flow-propose', 'propose-feat-my-feature'], ['flow-apply', 'existing']]) {
    const root = project();
    for (const dir of ['scripts', 'skills', 'prompts']) cpSync(join(PACK, dir), join(root, '.awf', dir), { recursive: true });
    cpSync(join(PACK, 'workflows', `${workflow}.yaml`), join(root, `.awf/workflows/${workflow}.yaml`));
    const change = workflow === 'flow-apply' ? 'existing' : 'feat-my-feature';
    const run = spawnSync('awf', ['run', workflow, '--input', `change=${change}`], { cwd: root, encoding: 'utf8', env: ATTENDED });

    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.ok(existsSync(join(root, `.worktrees/${tree}`)), run.stdout + run.stderr);
    assert.ok((run.stdout + run.stderr).includes(`The worktree .worktrees/${tree} is ready. Run again: cd .worktrees/${tree} && awf run openspec-tdd/${workflow} --input change=${change}`), run.stdout + run.stderr);
  }
});

// awf 0.11.9 gives a call_workflow step ExitCode 0 even when the sub-workflow fails: only its Status tells.
test('flow-propose: a drafting agent that writes nothing fails at the gates, and lists no failed gate as waived', { skip: spawnSync('awf', ['--help']).status !== 0 }, () => {
  const PACK = join(dirname(FLOW), '..');
  const root = project();
  for (const dir of ['scripts', 'skills', 'prompts']) cpSync(join(PACK, dir), join(root, '.awf', dir), { recursive: true });
  for (const workflow of ['flow-propose', 'flow-gate', 'flow-commit']) cpSync(join(PACK, 'workflows', `${workflow}.yaml`), join(root, `.awf/workflows/${workflow}.yaml`));
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'bin/claude'), '#!/usr/bin/env bash\necho done\n', { mode: 0o755 });
  git(root, 'switch', '-q', '-c', 'docs/propose-feat-my-feature');
  const run = spawnSync('awf', ['run', 'flow-propose', '--input', 'change=feat-my-feature'], { cwd: root, encoding: 'utf8', timeout: 180_000, env: { ...ATTENDED, PATH: `${join(root, 'bin')}:${process.env.PATH}` } });
  const report = JSON.parse(readFileSync(join(root, '.awf/status/flow-propose.json'), 'utf8'));

  assert.notEqual(run.status, 0, run.stdout + run.stderr);
  assert.equal(report.status, 'failed', JSON.stringify(report));
  assert.deepEqual(report.waived, []);
  assert.equal(report.attempts, 3, 'three gate-and-fix passes, then the final gate');
});

test('init reuses an existing worktree without creating it again', () => {
  const root = project();
  assert.equal(flow(root, 'init', 'propose', 'feat-my-feature').code, 0);
  writeFileSync(join(root, '.worktrees/propose-feat-my-feature/marker'), 'x');
  const run = flow(root, 'init', 'propose', 'feat-my-feature');
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /reused/);
  assert.ok(existsSync(join(root, '.worktrees/propose-feat-my-feature/marker')));
});

test('init update creates the worktree of a change present on main', () => {
  const root = project();
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(git(join(root, '.worktrees/propose-existing'), 'branch', '--show-current'), 'docs/propose-existing');
});

test('init propose exits 2 for a new change whose name does not start with a type, and names an example', () => {
  const run = flow(project(), 'init', 'propose', 'export-timeout');
  assert.equal(run.code, 2);
  assert.match(run.out, /feat-export-timeout/);
});

test('branch: <type>/<name> for a typed change, feat/<change> otherwise, change/<change> while only that branch from before 0.11 exists', () => {
  const root = project();
  assert.equal(flow(root, 'branch', 'fix-export-timeout').out.trim(), 'fix/export-timeout');
  assert.equal(flow(root, 'branch', 'existing').out.trim(), 'feat/existing');
  git(root, 'branch', 'change/existing');
  assert.equal(flow(root, 'branch', 'existing').out.trim(), 'change/existing');
  git(root, 'branch', 'feat/existing');
  assert.equal(flow(root, 'branch', 'existing').out.trim(), 'feat/existing', 'the typed branch wins once it exists');
  assert.equal(flow(root, 'branch', 'Not_Kebab').code, 2);
});

test('init update accepts a change present only in the proposal worktree', () => {
  const root = project();
  assert.equal(flow(root, 'init', 'propose', 'feat-fresh').code, 0);
  mkdirSync(join(root, '.worktrees/propose-feat-fresh/openspec/changes/feat-fresh'), { recursive: true });
  writeFileSync(join(root, '.worktrees/propose-feat-fresh/openspec/changes/feat-fresh/proposal.md'), '# fresh\n');
  assert.equal(flow(root, 'init', 'update', 'feat-fresh').code, 0);
});

// Throwaway worktree: files are written in it and the gate runs in its directory.
function flowEnv(root: string, env: Record<string, string>, ...args: string[]) {
  const run = spawnSync('bash', [FLOW, ...args], { cwd: root, encoding: 'utf8', env: { ...ATTENDED, ...env } });
  return { code: run.status, stdout: run.stdout, out: run.stdout + run.stderr };
}

test('init-agent exits 2 when the name or the task is not in kebab-case, and creates nothing', () => {
  const root = project();
  for (const args of [['Reviewer', 'fix-login'], ['reviewer', 'fix_login'], ['reviewer', '']]) {
    assert.equal(flow(root, 'init-agent', ...args).code, 2, args.join(' '));
  }
  assert.equal(existsSync(join(root, '.worktrees')), false);
});

test('init-agent creates .worktrees/<name>-<task> on branch agent/<name>-<task> and writes its report', () => {
  const root = project();
  const run = flowEnv(root, {}, 'init-agent', 'reviewer', 'fix-login');
  const tree = join(root, '.worktrees/reviewer-fix-login');
  assert.equal(run.code, 0, run.out);
  assert.equal(run.stdout, `Worktree created: ${tree}\n`);
  assert.equal(git(tree, 'branch', '--show-current'), 'agent/reviewer-fix-login');
  assert.deepEqual(JSON.parse(readFileSync(join(root, '.awf/status/agent-worktree/reviewer-fix-login.json'), 'utf8')), {
    name: 'reviewer', task: 'fix-login', branch: 'agent/reviewer-fix-login', worktree: tree,
  });
});

test('init-agent run from a worktree still places the agent worktree in the main worktree', () => {
  const root = project();
  flow(root, 'init-agent', 'a', 'one');
  const run = flowEnv(join(root, '.worktrees/a-one'), {}, 'init-agent', 'b', 'two');
  assert.equal(run.stdout, `Worktree created: ${join(root, '.worktrees/b-two')}\n`);
});

test('init-agent reuses a clean worktree, refuses one with changes unless AGENT_REPRISE=1', () => {
  const root = project();
  flow(root, 'init-agent', 'reviewer', 'fix-login');
  const tree = join(root, '.worktrees/reviewer-fix-login');
  assert.equal(flowEnv(root, {}, 'init-agent', 'reviewer', 'fix-login').stdout, `Worktree reused: ${tree}\n`);
  writeFileSync(join(tree, 'untracked.txt'), 'x');
  const refused = flow(root, 'init-agent', 'reviewer', 'fix-login');
  assert.equal(refused.code, 2);
  assert.match(refused.out, /reviewer-fix-login has uncommitted changes/);
  assert.match(refused.out, /AGENT_REPRISE=1/);
  const resumed = flowEnv(root, { AGENT_REPRISE: '1' }, 'init-agent', 'reviewer', 'fix-login');
  assert.equal(resumed.code, 0);
  assert.equal(resumed.stdout, `Worktree reused: ${tree}\n`);
});

test('init-agent checks out an existing branch, and exits 2 when the base branch is missing', () => {
  const root = project();
  git(root, 'branch', 'agent/reviewer-fix-login');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'later');
  const run = flow(root, 'init-agent', 'reviewer', 'fix-login');
  assert.equal(run.code, 0, run.out);
  assert.equal(git(join(root, '.worktrees/reviewer-fix-login'), 'log', '-1', '--format=%s'), 'init');
  assert.equal(flowEnv(root, { BASE_BRANCH: 'nope' }, 'init-agent', 'other', 'task').code, 2);
});

test('init-agent links the packs installed in the main worktree into the new worktree', () => {
  const root = project();
  mkdirSync(join(root, '.awf/workflow-packs/openspec-tdd'), { recursive: true });
  writeFileSync(join(root, '.git/info/exclude'), '/.awf/workflow-packs\n');
  flow(root, 'init-agent', 'reviewer', 'fix-login');
  const tree = join(root, '.worktrees/reviewer-fix-login');
  assert.ok(existsSync(join(tree, '.awf/workflow-packs/openspec-tdd')));
  assert.equal(git(tree, 'status', '--porcelain'), '');
});

function dirty(root: string, ...files: string[]): void {
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), 'x');
  }
}

test('gate scope update accepts the files of the change and returns 0', () => {
  const root = project();
  dirty(root, 'openspec/changes/feat-my-feature/proposal.md', 'openspec/changes/feat-my-feature/specs/a/spec.md');
  assert.equal(flow(root, 'gate', 'scope', 'update', 'feat-my-feature').code, 0);
});

test('gate scope propose accepts a worktree without changes', () => {
  assert.equal(flow(project(), 'gate', 'scope', 'propose', 'feat-my-feature').code, 0);
});

test('gate scope update rejects a file outside the change, names it and returns 30', () => {
  const root = project();
  dirty(root, 'openspec/changes/feat-my-feature/proposal.md', 'api/src/Foo.php');
  const run = flow(root, 'gate', 'scope', 'update', 'feat-my-feature');
  assert.equal(run.code, 30);
  assert.match(run.out, /api\/src\/Foo\.php/);
});

test('gate scope update rejects the directory of another change', () => {
  const root = project();
  dirty(root, 'openspec/changes/existing/proposal.md');
  assert.equal(flow(root, 'gate', 'scope', 'update', 'feat-my-feature').code, 30);
});

test('gate scope update rejects a directory whose name extends the change name', () => {
  const root = project();
  dirty(root, 'openspec/changes/feat-my-feature-bis/proposal.md');
  assert.equal(flow(root, 'gate', 'scope', 'update', 'feat-my-feature').code, 30);
});

test('gate scope sync accepts openspec/specs and rejects a change', () => {
  const root = project();
  dirty(root, 'openspec/specs/cap/spec.md');
  assert.equal(flow(root, 'gate', 'scope', 'sync', 'feat-my-feature').code, 0);
  dirty(root, 'openspec/changes/feat-my-feature/proposal.md');
  assert.equal(flow(root, 'gate', 'scope', 'sync', 'feat-my-feature').code, 30);
});

test('gate scope rejects a changed tracked file and a deleted file', () => {
  const root = project();
  writeFileSync(join(root, 'openspec/changes/existing/proposal.md'), 'changed\n');
  assert.equal(flow(root, 'gate', 'scope', 'update', 'feat-my-feature').code, 30);
});

test('gate scope exits 2 for an unknown command', () => {
  assert.equal(flow(project(), 'gate', 'scope', 'dance', 'feat-my-feature').code, 2);
});

test('gate scope exits 2 for a change that is not in kebab-case', () => {
  assert.equal(flow(project(), 'gate', 'scope', 'update', 'My_Feature').code, 2);
});

test('gate explore returns 0 when openspec/ is untouched, even if the rest changes', () => {
  const root = project();
  dirty(root, 'notes.txt');
  assert.equal(flow(root, 'gate', 'explore').code, 0);
});

test('gate explore returns 30 and names the changed file under openspec/', () => {
  const root = project();
  dirty(root, 'openspec/changes/fresh/proposal.md');
  const run = flow(root, 'gate', 'explore');
  assert.equal(run.code, 30);
  assert.match(run.out, /openspec\/changes\/fresh\/proposal\.md/);
});

test('gate exits 2 for an unknown gate', () => {
  assert.equal(flow(project(), 'gate', 'dance').code, 2);
});

// commit: the workflow commits, the agent never does.
function lastMessage(root: string): string {
  return git(root, 'log', '-1', '--format=%B');
}

test('commit propose writes its message, with no trailer and no tool mention', () => {
  const root = project();
  dirty(root, 'openspec/changes/feat-my-feature/proposal.md');
  const run = flow(root, 'commit', 'propose', 'feat-my-feature');
  assert.equal(run.code, 0, run.out);
  assert.equal(lastMessage(root).trim(), 'docs(openspec): propose change feat-my-feature');
  assert.equal(git(root, 'status', '--porcelain'), '');
});

test('commit update and sync each have their message', () => {
  const root = project();
  dirty(root, 'openspec/changes/existing/a.md');
  assert.equal(flow(root, 'commit', 'update', 'existing').code, 0);
  assert.equal(lastMessage(root).trim(), 'docs(openspec): update change existing');
  dirty(root, 'openspec/specs/cap/spec.md');
  assert.equal(flow(root, 'commit', 'sync', 'existing').code, 0);
  assert.equal(lastMessage(root).trim(), 'docs(openspec): sync the specs of change existing');
});

test('commit archive has its message', () => {
  const root = project();
  dirty(root, 'openspec/changes/archive/existing/proposal.md');
  assert.equal(flow(root, 'commit', 'archive', 'existing').code, 0);
  assert.equal(lastMessage(root).trim(), 'docs(openspec): archive change existing');
});

test('commit adds no tool trailer', () => {
  const root = project();
  dirty(root, 'openspec/changes/feat-my-feature/proposal.md');
  flow(root, 'commit', 'propose', 'feat-my-feature');
  assert.doesNotMatch(lastMessage(root), /Co-Authored-By|Claude|agent|session|Generated/i);
});

test('commit without changes returns 0 and creates no commit', () => {
  const root = project();
  const before = git(root, 'rev-parse', 'HEAD');
  const run = flow(root, 'commit', 'propose', 'feat-my-feature');
  assert.equal(run.code, 0, run.out);
  assert.equal(git(root, 'rev-parse', 'HEAD'), before);
});

test('commit exits 2 for an invalid command or change', () => {
  const root = project();
  assert.equal(flow(root, 'commit', 'dance', 'feat-my-feature').code, 2);
  assert.equal(flow(root, 'commit', 'propose', 'My_Feature').code, 2);
});

// report: JSON report and exit code per phase.
function report(root: string, command: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, `.awf/status/flow-${command}.json`), 'utf8'));
}

test('report writes command, change, phase, attempts, waived gates and status', () => {
  const root = project();
  const run = flow(root, 'report', 'update', 'feat-my-feature', 'done', '2', 'success', 'dod', 'deltas');
  assert.equal(run.code, 0, run.out);
  assert.deepEqual(report(root, 'update'), {
    command: 'update',
    change: 'feat-my-feature',
    phase: 'done',
    attempts: 2,
    waived: ['dod', 'deltas'],
    status: 'success',
  });
});

test('a gate failure report writes phase gate, 3 attempts, status failed, and returns 30', () => {
  const root = project();
  const run = flow(root, 'report', 'propose', 'feat-my-feature', 'gate', '3', 'failed');
  assert.equal(run.code, 30);
  const json = report(root, 'propose');
  assert.equal(json.phase, 'gate');
  assert.equal(json.attempts, 3);
  assert.equal(json.status, 'failed');
  assert.deepEqual(json.waived, []);
});

test('report returns 2 for a failed input and 3 for a failed agent', () => {
  const root = project();
  assert.equal(flow(root, 'report', 'sync', 'feat-my-feature', 'input', '0', 'failed').code, 2);
  assert.equal(flow(root, 'report', 'sync', 'feat-my-feature', 'agent', '1', 'failed').code, 3);
  assert.equal(report(root, 'sync').phase, 'agent');
});

test('a merge failure report writes phase merge and returns 30', () => {
  const root = project();
  assert.equal(flow(root, 'report', 'accept', 'feat-my-feature', 'merge', '0', 'failed').code, 30);
  assert.equal(report(root, 'accept').phase, 'merge');
});

test('report exits 2 for invalid arguments and writes no report', () => {
  const root = project();
  assert.equal(flow(root, 'report', 'dance', 'feat-my-feature', 'gate', '1', 'failed').code, 2);
  assert.equal(flow(root, 'report', 'update', 'My_Feature', 'gate', '1', 'failed').code, 2);
  assert.equal(flow(root, 'report', 'update', 'feat-my-feature', 'elsewhere', '1', 'failed').code, 2);
  assert.equal(flow(root, 'report', 'update', 'feat-my-feature', 'gate', 'x', 'failed').code, 2);
  assert.equal(flow(root, 'report', 'update', 'feat-my-feature', 'gate', '1', 'meh').code, 2);
  assert.equal(flow(root, 'report', 'update', 'feat-my-feature', 'commit', '1', 'failed').code, 2);
  assert.equal(existsSync(join(root, '.awf/status')), false);
});

// flow-gate and flow-commit: the five drafting workflows call them through call_workflow.
const WORKFLOWS = join(dirname(FLOW), '..', 'workflows');
const DRAFTING = ['propose', 'update', 'sync', 'archive', 'accept'];
const GATES = ['scope', 'validation', 'deltas', 'synced', 'dod', 'boxes', 'manual', 'levels', 'premerge', 'waivers'];

for (const name of DRAFTING) {
  test(`flow-${name} calls flow-gate and flow-commit through call_workflow`, () => {
    const text = readFileSync(join(WORKFLOWS, `flow-${name}.yaml`), 'utf8');
    for (const called of ['flow-gate', 'flow-commit']) {
      assert.match(text, new RegExp(`type:\\s*call_workflow\\s*\\n(?:\\s+\\w+:.*\\n)*?\\s+workflow:\\s*${called}\\s*$`, 'm'), `${name} must call ${called}`);
    }
  });
}

// propose, update and sync share one shape, repeated in each YAML file (awf has no inheritance).
const DRAFTING_SHAPE = ['init', 'agent', 'gate_loop', 'commit', 'report'];
const SKILLS: Record<string, string> = {
  propose: 'openspec-writer, openspec-propose',
  update: 'openspec-writer, openspec-update-change',
  sync: 'specs-synchronizer, openspec-sync-specs',
};

for (const [name, skills] of Object.entries(SKILLS)) {
  test(`flow-${name} follows the drafting shape and declares its skills`, () => {
    const text = readFileSync(join(WORKFLOWS, `flow-${name}.yaml`), 'utf8');
    const states = [...(text.split(/^states:\s*$/m)[1] ?? '').matchAll(/^ {2}([a-z_]+):\s*$/gm)].map((m) => m[1]);
    const positions = DRAFTING_SHAPE.map((state) => states.indexOf(state));
    assert.ok(positions.every((p) => p >= 0), `missing states: ${DRAFTING_SHAPE.filter((_, i) => positions[i] < 0).join(', ')}`);
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'the states of the drafting shape are out of order');
    const entries = skills.split(', ').map((skill) => `\\n {6}- path: \\.\\./skills/${skill}`).join('');
    assert.match(text, new RegExp(`skills:${entries}\\n`), `expected skills: ${skills}`);
    assert.match(text, /prompt_file:.*flow-agent\.md/);
    assert.match(text, /prompt_file:.*flow-fix\.md/);
  });
}

const block = (text: string, state: string) => text.split(new RegExp(`^  ${state}:\\s*$`, 'm'))[1]?.split(/^  \w+:\s*$/m)[0] ?? '';

// The purge of pass proofs follows the commit, and its exit code does not change the outcome of the archive.
test('flow-archive purges the proofs after the commit, and reaches the success report whether the purge succeeds or not', () => {
  const text = readFileSync(join(WORKFLOWS, 'flow-archive.yaml'), 'utf8');
  assert.match(block(text, 'commit'), /^ {4}on_success: purge$/m);
  assert.match(block(text, 'purge'), /^ {4}command: bash \{\{\.awf\.scripts_dir\}\}\/tdd-gate\.sh proofs purge$/m);
  assert.match(block(text, 'purge'), /^ {4}on_success: report$/m);
  assert.match(block(text, 'purge'), /^ {4}on_failure: report$/m);
});

// The dependencies are installed after the open boxes are rejected and before any replay.
test('flow-archive installs the dependencies between open_boxes and replay, and exits through report_gate (code 30) on failure', () => {
  const text = readFileSync(join(WORKFLOWS, 'flow-archive.yaml'), 'utf8');
  assert.match(block(text, 'open_boxes'), /^ {4}on_success: dependencies$/m);
  assert.match(block(text, 'dependencies'), /^ {4}command: bash \{\{\.awf\.scripts_dir\}\}\/commands\.sh deps \.$/m);
  assert.match(block(text, 'dependencies'), /^ {4}on_success: replay$/m);
  assert.match(block(text, 'dependencies'), /^ {4}on_failure: report_gate$/m);
  assert.match(block(text, 'report_gate'), /status: 30/);
});

test('flow-gate has one state per gate, each calling flow.sh', () => {
  const text = readFileSync(join(WORKFLOWS, 'flow-gate.yaml'), 'utf8');
  for (const gate of GATES) assert.match(block(text, gate), /flow\.sh/, `state ${gate} must call flow.sh`);
});

test('gate synced returns 30 when openspec/specs/ misses a requirement of a delta, 0 once the sync carried it', () => {
  const root = project();
  const requirement = '### Requirement: Export\n\nThe system SHALL export.\n\n#### Scenario: x\n\n- **WHEN** a\n- **THEN** b\n';
  mkdirSync(join(root, 'openspec/changes/existing/specs/exports'), { recursive: true });
  writeFileSync(join(root, 'openspec/changes/existing/specs/exports/spec.md'), `## ADDED Requirements\n\n${requirement}`);
  const run = flow(root, 'gate', 'synced', 'existing');
  assert.equal(run.code, 30);
  assert.match(run.out, /exports: ADDED "Export"/);
  mkdirSync(join(root, 'openspec/specs/exports'), { recursive: true });
  writeFileSync(join(root, 'openspec/specs/exports/spec.md'), `# Exports\n\n## Purpose\n\nP.\n\n## Requirements\n\n${requirement}`);
  assert.equal(flow(root, 'gate', 'synced', 'existing').code, 0);
});

test('flow-update lets its agents delete a file of the change with git rm, and nothing else', () => {
  const text = readFileSync(join(WORKFLOWS, 'flow-update.yaml'), 'utf8');
  for (const state of ['agent', 'fix']) {
    const tools = /allowed_tools: "([^"]*)"/.exec(block(text, state))?.[1] ?? '';
    assert.ok(tools.split(',').includes('Bash(git rm:*)'), `${state}: ${tools}`);
    assert.ok(!tools.split(',').some((tool) => tool === 'Bash' || tool.startsWith('Bash(rm')), `${state} must not get a free rm: ${tools}`);
  }
});

test('flow-sync deletes the main specs left empty after the agent and after the fix agent', () => {
  const text = readFileSync(join(WORKFLOWS, 'flow-sync.yaml'), 'utf8');
  for (const state of ['agent_check', 'fix_check']) assert.match(block(text, state), /openspec-tasks\.sh prune-specs \{\{\.inputs\.change\}\} \|\| exit \$\?/, state);
});

test('flow-gate runs the synced gate for sync only', () => {
  assert.match(block(readFileSync(join(WORKFLOWS, 'flow-gate.yaml'), 'utf8'), 'synced'), /case '\{\{\.inputs\.command\}\}' in sync\) ;; \*\) exit 0 ;; esac/);
});

test('gate manual returns 30 for a manual task with neither a "Verified by" command nor "Manual", 0 once it has one', () => {
  const root = project();
  const tasks = join(root, 'openspec/changes/existing/tasks.md');
  writeFileSync(tasks, '## 1. Docs\n\n- [ ] 1.1 [docs] Rewrite the README, vérifier par une relecture\n');
  const run = flow(root, 'gate', 'manual', 'existing');
  assert.equal(run.code, 30);
  assert.match(run.out, /1\.1/);
  writeFileSync(tasks, '## 1. Docs\n\n- [ ] 1.1 [docs] Rewrite the README. Vérifié par : `test -f README.md`\n');
  assert.equal(flow(root, 'gate', 'manual', 'existing').code, 0);
});

test('gate levels returns 30 for a slice without a test level when its language declares levels, 0 once it has one', () => {
  const root = project();
  mkdirSync(join(root, '.awf'), { recursive: true });
  writeFileSync(join(root, '.awf/languages.yaml'), "php:\n  workflow: tdd-slice-php\n  levels:\n    unit: '^api/tests/Unit/'\n");
  const tasks = join(root, 'openspec/changes/existing/tasks.md');
  writeFileSync(tasks, '## 1. Orders\n\n- [ ] 1.1 Total\n  - [ ] 1.1.1 [php] The total sums the lines\n');
  const run = flow(root, 'gate', 'levels', 'existing');
  assert.equal(run.code, 30);
  assert.match(run.out, /1\.1\.1/);
  writeFileSync(tasks, '## 1. Orders\n\n- [ ] 1.1 Total\n  - [ ] 1.1.1 [php] [unit] The total sums the lines\n');
  assert.equal(flow(root, 'gate', 'levels', 'existing').code, 0);
});

test('flow-gate runs the levels gate for propose and update only', () => {
  const levels = block(readFileSync(join(WORKFLOWS, 'flow-gate.yaml'), 'utf8'), 'levels');
  assert.match(levels, /case '\{\{\.inputs\.command\}\}' in propose\|update\) ;; \*\) exit 0 ;; esac/);
});

test('flow-gate runs the manual gate for propose and update only', () => {
  const manual = block(readFileSync(join(WORKFLOWS, 'flow-gate.yaml'), 'utf8'), 'manual');
  assert.match(manual, /case '\{\{\.inputs\.command\}\}' in propose\|update\) ;; \*\) exit 0 ;; esac/);
});

// Runs the premerge gate on the change "existing" with this tasks.md.
function premerge(tasks: string) {
  const root = project();
  writeFileSync(join(root, 'openspec/changes/existing/tasks.md'), tasks);
  return flow(root, 'gate', 'premerge', 'existing');
}

test('gate premerge returns 30 for a criterion that runs the sync check, checked or not, names it and says why and what to do', () => {
  for (const box of [' ', 'x']) {
    const run = premerge(`## Definition of Done\n\n- [ ] D1 The suite passes. Verified by: \`make test\`\n- [${box}] D3 Main specs synced. Verified by: \`bash scripts/flow.sh gate synced existing\`\n`);
    assert.equal(run.code, 30, run.out);
    for (const part of [/\bD3\b/, /\/flow:sync/, /before the merge/, /tasks\.md/, /openspec\/config\.yaml/]) assert.match(run.out, part);
    assert.doesNotMatch(run.out, /\bD1\b/);
  }
});

test('gate premerge returns 30 for a sync check whose script path is quoted', () => {
  const run = premerge('## Definition of Done\n\n- [ ] D1 Main specs synced. Verified by: `bash "$PACK/scripts/flow.sh" gate synced existing`\n');
  assert.equal(run.code, 30, run.out);
  assert.match(run.out, /\bD1\b/);
});

test('gate premerge returns 0 for a criterion that runs another gate', () => {
  const run = premerge('## Definition of Done\n\n- [ ] D1 The deltas are valid. Verified by: `bash scripts/flow.sh gate deltas existing`\n');
  assert.equal(run.code, 0, run.out);
});

test('gate premerge returns 0 for a sync check cited by a task outside the Definition of Done', () => {
  const run = premerge('## Definition of Done\n\n- [ ] D1 The suite passes. Verified by: `make test`\n\n## 1. Docs\n\n- [ ] 1.1 [docs] Describe the sync. Verified by: `bash scripts/flow.sh gate synced existing`\n');
  assert.equal(run.code, 0, run.out);
});

test('gate premerge returns 0 for a change without a Definition of Done', () => {
  const run = premerge('## 1. Docs\n\n- [ ] 1.1 [docs] Rewrite the README. Verified by: `test -f README.md`\n');
  assert.equal(run.code, 0, run.out);
});

test('flow-gate runs the premerge gate for propose and update only, between levels and waivers', () => {
  const text = readFileSync(join(WORKFLOWS, 'flow-gate.yaml'), 'utf8');
  const state = block(text, 'premerge');
  assert.match(state, /case '\{\{\.inputs\.command\}\}' in propose\|update\) ;; \*\) exit 0 ;; esac/);
  assert.match(state, /flow\.sh gate premerge .*\|\| echo premerge >> \.awf\/status\/flow-gate\.failed$/m);
  assert.match(state, /^ {4}on_success: waivers$/m);
  assert.match(block(text, 'levels'), /^ {4}on_success: premerge$/m);
});

// Runs the boxes gate on the change "existing" with these lines of tasks.md.
function boxes(...lines: string[]) {
  const root = project();
  writeFileSync(join(root, 'openspec/changes/existing/tasks.md'), `${lines.join('\n')}\n`);
  return flow(root, 'gate', 'boxes', 'existing');
}

// Checks the code 30, the line numbers and the three forms that the tools read.
function rejectsBoxes(run: ReturnType<typeof flow>, ...lines: number[]) {
  assert.equal(run.code, 30, run.out);
  assert.match(run.out, new RegExp(`lines: ${lines.join(' ')}\\.`));
  for (const form of ['"- [ ] <n>.<n> text"', '"  - [ ] <n>.<n>.<n> [<language>] text"', '"- [ ] D<n> text"']) assert.ok(run.out.includes(form), `missing form ${form}: ${run.out}`);
}

// Definition of Done, then a task and its slice, all at their place: 9 lines.
const READ_BOXES = [
  '## Definition of Done', '', '- [ ] D1 The suite passes. Verified by: `make test`', '- [x] D2 The export works. Verified by: Manual', '',
  '## 3. Export', '', '- [x] 3.3 Prepare the export', '  - [ ] 3.3.1 [ts] Prepare the export',
];

test('gate boxes returns 30 for a box in the middle of a line, with the line number and the form of a task', () => {
  rejectsBoxes(boxes(...READ_BOXES, '', '', '- [ ] 3.4 Add the export - [ ] 3.5 Add the import'), 12);
});

test('gate boxes returns 30 for a checked box after a sentence, with the line number', () => {
  rejectsBoxes(boxes(...READ_BOXES, 'See the export. - [x] 3.5 Add the import'), 10);
});

test('gate boxes returns 30 for a box without a number, with the line number and the form of a task', () => {
  rejectsBoxes(boxes(...READ_BOXES, '- [ ] Add the import'), 10);
});

test('gate boxes returns 30 for a slice after four spaces or none, with the line number and the form of a slice', () => {
  for (const indent of ['    ', '']) rejectsBoxes(boxes(...READ_BOXES, `${indent}- [ ] 3.4.1 [ts] Add the export`), 10);
});

test('gate boxes returns 30 for a criterion outside the Definition of Done, with the line number', () => {
  rejectsBoxes(boxes(...READ_BOXES, '- [ ] D5 The export works. Verified by: Manual'), 10);
});

test('gate boxes gives the numbers of both lines for two unread boxes, one after a criterion and one after a slice', () => {
  const lines = [...READ_BOXES];
  lines[3] += ' - [ ] D3 The import works';
  lines[8] += ' - [ ] 3.3.2 [ts] Prepare the import';
  rejectsBoxes(boxes(...lines), 4, 9);
});

test('gate boxes returns 0 when tasks, slices and criteria are at their place', () => {
  const run = boxes(...READ_BOXES);
  assert.equal(run.code, 0, run.out);
});

test('gate boxes returns 0 for a box cited in inline code', () => {
  const run = boxes(...READ_BOXES, '- [ ] 3.4 Describe the box `- [ ] 1.1` and the box ``- [x] 1.2``');
  assert.equal(run.code, 0, run.out);
});

test('gate boxes returns 30 for a box after inline code', () => {
  rejectsBoxes(boxes(...READ_BOXES, '`export` - [ ] 3.5 Add the import'), 10);
});

// The filter on the command covers both scenarios: an unread box fails propose and update, and the gate does not run for the others.
test('flow-gate runs the boxes gate for propose and update only, between dod and manual', () => {
  const text = readFileSync(join(WORKFLOWS, 'flow-gate.yaml'), 'utf8');
  const state = block(text, 'boxes');
  assert.match(state, /case '\{\{\.inputs\.command\}\}' in propose\|update\) ;; \*\) exit 0 ;; esac/);
  assert.match(state, /flow\.sh gate boxes .*\|\| echo boxes >> \.awf\/status\/flow-gate\.failed$/m);
  assert.match(state, /^ {4}on_success: manual$/m);
  assert.match(block(text, 'dod'), /^ {4}on_success: boxes$/m);
});

// Checks that an instruction file of the drafting agent excludes the criteria that need the merge, whatever its line breaks.
function excludesMergeCriteria(path: string): string {
  const text = readFileSync(join(WORKFLOWS, '..', path), 'utf8').replace(/\s+/g, ' ');
  const missing = ['before the merge', '/flow:sync', '/flow:archive', 'premerge'].filter((part) => !text.includes(part));
  assert.deepEqual(missing, [], `${path} does not mention: ${missing.join(', ')}`);
  return text;
}

test('the instructions of a new change exclude a criterion that needs the merge, and do not ask for the main specs synced', () => {
  const skill = excludesMergeCriteria('skills/openspec-propose/SKILL.md');
  assert.ok(!skill.includes('main specs synced'), 'skills/openspec-propose/SKILL.md still asks for "main specs synced"');
  excludesMergeCriteria('prompts/flow-agent.md');
});

test('the instructions of a revision exclude a criterion that needs the merge', () => {
  excludesMergeCriteria('skills/openspec-update-change/SKILL.md');
  excludesMergeCriteria('prompts/flow-agent.md');
});

test('gate deltas returns 0 without a delta and 30 with a requirement that is too long', () => {
  const root = project();
  assert.equal(flow(root, 'gate', 'deltas', 'existing').code, 0);
  mkdirSync(join(root, 'openspec/changes/existing/specs/cap'), { recursive: true });
  writeFileSync(
    join(root, 'openspec/changes/existing/specs/cap/spec.md'),
    `## ADDED Requirements\n\n### Requirement: Long\nThe system SHALL ${'x'.repeat(600)}.\n\n#### Scenario: S\n- **WHEN** a\n- **THEN** b\n`,
  );
  assert.equal(flow(root, 'gate', 'deltas', 'existing').code, 30);
});

// waive: registry and log under <git-common-dir>/awf/.
function dayPlus(n: number): string {
  return new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
}

function projectWithAuthor(): string {
  const root = project();
  git(root, 'config', 'user.name', 'Alice Test');
  return root;
}

const registry = (root: string) => join(root, '.git/awf/waivers.yaml');
const log = (root: string) => join(root, '.git/awf/waivers.log');

test('waive writes a registry line with change, gate, reason, author, grant date and expiry at 30 days', () => {
  const root = projectWithAuthor();
  const run = flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'slow test under load');
  assert.equal(run.code, 0, run.out);
  const line = readFileSync(registry(root), 'utf8').trim();
  assert.match(line, /change: feat-my-feature/);
  assert.match(line, /gate: review-ts/);
  assert.match(line, /reason: "slow test under load"/);
  assert.match(line, /author: "Alice Test"/);
  assert.match(line, new RegExp(`granted: ${dayPlus(0)}`));
  assert.match(line, new RegExp(`expires: ${dayPlus(30)}`));
});

test('waive without a reason or with an empty reason returns 2, asks for the reason and writes nothing', () => {
  const root = projectWithAuthor();
  for (const args of [[], ['--reason', ''], ['--reason', '  ']]) {
    const run = flow(root, 'waive', 'feat-my-feature', 'review-ts', ...args);
    assert.equal(run.code, 2);
    assert.match(run.out, /--reason/);
  }
  assert.equal(existsSync(registry(root)), false);
  assert.equal(existsSync(log(root)), false);
});

test('waive --days shortens the duration', () => {
  const root = projectWithAuthor();
  assert.equal(flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x', '--days', '7').code, 0);
  assert.match(readFileSync(registry(root), 'utf8'), new RegExp(`expires: ${dayPlus(7)}`));
});

test('waive --days 45 returns 2, names the 30-day maximum and writes nothing', () => {
  const root = projectWithAuthor();
  const run = flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x', '--days', '45');
  assert.equal(run.code, 2);
  assert.match(run.out, /30 days/);
  assert.equal(existsSync(registry(root)), false);
});

test('waive exits 2 for --days zero, negative or not an integer', () => {
  const root = projectWithAuthor();
  for (const days of ['0', '-3', 'abc', '2.5']) {
    assert.equal(flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x', '--days', days).code, 2, days);
  }
  assert.equal(existsSync(registry(root)), false);
});

test('waive exits 2 for an invalid change or gate, an unknown argument and a reason on several lines', () => {
  const root = projectWithAuthor();
  assert.equal(flow(root, 'waive', 'My_Feature', 'review-ts', '--reason', 'x').code, 2);
  assert.equal(flow(root, 'waive', 'feat-my-feature', 'Review TS', '--reason', 'x').code, 2);
  assert.equal(flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x', '--force').code, 2);
  assert.equal(flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'a\nb').code, 2);
  assert.equal(existsSync(registry(root)), false);
});

test('waive exits 2 without a git author', () => {
  const root = project();
  const run = spawnSync('bash', [FLOW, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_CODE_SESSION_ATTENDED: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /user\.name/);
  assert.equal(existsSync(registry(root)), false);
});

test('waive escapes the quotes and backslashes of the reason in the registry', () => {
  const root = projectWithAuthor();
  assert.equal(flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'says "yes" \\ no').code, 0);
  assert.match(readFileSync(registry(root), 'utf8'), /reason: "says \\"yes\\" \\\\ no"/);
});

test('waive logs the grant and appends without losing a line', () => {
  const root = projectWithAuthor();
  flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'one');
  flow(root, 'waive', 'other', 'review-php', '--reason', 'two');
  const lines = readFileSync(log(root), 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z grant feat-my-feature review-ts Alice Test/);
  assert.match(lines[1], / grant other review-php /);
  assert.equal(readFileSync(registry(root), 'utf8').trim().split('\n').length, 2);
});

test('shared registry: the main worktree and a worktree read the same registry, git status stays empty', () => {
  const root = projectWithAuthor();
  const tree = `${root}-w`;
  roots.push(tree);
  git(root, 'worktree', 'add', '-q', '-b', 'b', tree);
  assert.equal(flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x').code, 0);
  assert.equal(flow(tree, 'waived', 'feat-my-feature', 'review-ts').code, 0);
  assert.equal(flow(tree, 'waive', 'other', 'review-php', '--reason', 'y').code, 0);
  assert.equal(flow(root, 'waived', 'other', 'review-php').code, 0);
  assert.equal(readFileSync(registry(root), 'utf8').trim().split('\n').length, 2);
  assert.equal(existsSync(join(tree, '.awf')), false);
  assert.equal(git(root, 'status', '--porcelain', '--untracked-files=all'), '');
  assert.match(flow(tree, 'context').out, /Valid waivers:\n {2}- \{change: feat-my-feature/);
});

test('migrate copies both tracked files without losing a line, removes them from git, and returns 0 with nothing to migrate', () => {
  const root = projectWithAuthor();
  assert.equal(flow(root, 'migrate').code, 0);
  assert.equal(existsSync(registry(root)), false);
  assert.equal(flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x').code, 0);
  mkdirSync(join(root, '.awf'), { recursive: true });
  writeFileSync(join(root, '.awf/waivers.yaml'), '- old line\n- other line\n');
  writeFileSync(join(root, '.awf/waivers.log'), 'old grant\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'tracked registry');
  assert.equal(flow(root, 'migrate').code, 0);
  const lines = readFileSync(registry(root), 'utf8').trim().split('\n');
  assert.equal(lines.length, 3);
  assert.deepEqual(lines.slice(-2), ['- old line', '- other line']);
  assert.match(readFileSync(log(root), 'utf8'), /old grant\n$/);
  assert.equal(existsSync(join(root, '.awf/waivers.yaml')), false);
  assert.equal(git(root, 'ls-files', '.awf'), '');
  assert.equal(flow(root, 'migrate').code, 0);
  assert.equal(readFileSync(registry(root), 'utf8').trim().split('\n').length, 3);
});

// waived: a failed gate passes when a valid waiver exists.
function writeRegistry(root: string, change: string, gate: string, expires: string): void {
  mkdirSync(join(root, '.git/awf'), { recursive: true });
  writeFileSync(
    registry(root),
    `- {change: ${change}, gate: ${gate}, reason: "reason", author: "Alice Test", granted: 2026-01-01, expires: ${expires}}\n`,
  );
}

test('waived returns 0 for a valid waiver, says the gate is waived and logs the use', () => {
  const root = projectWithAuthor();
  flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x');
  const run = flow(root, 'waived', 'feat-my-feature', 'review-ts');
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /Gate review-ts waived for feat-my-feature by Alice Test until \d{4}-\d{2}-\d{2} \(waiver in \S+waivers\.yaml\)\./);
  const lines = readFileSync(log(root), 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z use feat-my-feature review-ts Alice Test/);
});

test('waived accepts a waiver that expires today', () => {
  const root = projectWithAuthor();
  writeRegistry(root, 'feat-my-feature', 'review-ts', dayPlus(0));
  assert.equal(flow(root, 'waived', 'feat-my-feature', 'review-ts').code, 0);
});

test('waived returns 30 for an expired waiver, without logging a use', () => {
  const root = projectWithAuthor();
  writeRegistry(root, 'feat-my-feature', 'review-ts', dayPlus(-1));
  const run = flow(root, 'waived', 'feat-my-feature', 'review-ts');
  assert.equal(run.code, 30);
  assert.match(run.out, /expired/);
  assert.equal(existsSync(log(root)), false);
});

test('waived returns 30 without a registry, for another change or another gate', () => {
  const root = projectWithAuthor();
  assert.equal(flow(root, 'waived', 'feat-my-feature', 'review-ts').code, 30);
  writeRegistry(root, 'feat-my-feature', 'review-ts', dayPlus(5));
  assert.equal(flow(root, 'waived', 'other', 'review-ts').code, 30);
  assert.equal(flow(root, 'waived', 'feat-my-feature', 'review-php').code, 30);
  assert.equal(flow(root, 'waived', 'feat-my-feature', 'review').code, 30);
  assert.equal(existsSync(log(root)), false);
});

test('waived is not fooled by a reason that imitates a registry line', () => {
  const root = projectWithAuthor();
  flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', ', change: other, gate: review-php, reason: "x", expires: 2999-01-01}');
  assert.equal(flow(root, 'waived', 'other', 'review-php').code, 30);
});

test('waived exits 2 for an invalid change or gate', () => {
  const root = projectWithAuthor();
  assert.equal(flow(root, 'waived', 'My_Feature', 'review-ts').code, 2);
  assert.equal(flow(root, 'waived', 'feat-my-feature', 'Review TS').code, 2);
});

// fingerprint: the registry and the log do not change during an agent step.
test('fingerprint check returns 0 when the registry and the log did not change during the step', () => {
  const root = projectWithAuthor();
  flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x');
  assert.equal(flow(root, 'fingerprint', 'save').code, 0);
  assert.equal(flow(root, 'fingerprint', 'check').code, 0);
});

test('fingerprint check returns 0 when the registry exists neither before nor after', () => {
  const root = projectWithAuthor();
  flow(root, 'fingerprint', 'save');
  assert.equal(flow(root, 'fingerprint', 'check').code, 0);
});

test('fingerprint check returns 30 and names the registry that an agent changed', () => {
  const root = projectWithAuthor();
  flow(root, 'waive', 'feat-my-feature', 'review-ts', '--reason', 'x');
  flow(root, 'fingerprint', 'save');
  writeRegistry(root, 'feat-my-feature', 'review-php', dayPlus(30));
  const run = flow(root, 'fingerprint', 'check');
  assert.equal(run.code, 30);
  assert.match(run.out, /awf\/waivers\.yaml/);
  assert.doesNotMatch(run.out, /waivers\.log/);
});

test('fingerprint check returns 30 when an agent creates the registry or deletes the log', () => {
  const root = projectWithAuthor();
  flow(root, 'fingerprint', 'save');
  writeRegistry(root, 'feat-my-feature', 'review-ts', dayPlus(30));
  assert.equal(flow(root, 'fingerprint', 'check').code, 30);

  flow(root, 'waive', 'a', 'b', '--reason', 'x');
  flow(root, 'fingerprint', 'save');
  rmSync(log(root));
  const run = flow(root, 'fingerprint', 'check');
  assert.equal(run.code, 30);
  assert.match(run.out, /awf\/waivers\.log/);
});

test('fingerprint check without a recorded fingerprint returns 2', () => {
  assert.equal(flow(projectWithAuthor(), 'fingerprint', 'check').code, 2);
});

// flow-archive and flow-accept: an open box stops the run (2), a command that fails on replay too (30).
function changeWithDod(root: string, change: string, criteria: string, tasks = '- [x] 1.1 Done.\n'): void {
  mkdirSync(join(root, 'openspec/changes', change), { recursive: true });
  writeFileSync(join(root, 'openspec/changes', change, 'tasks.md'), `# Tasks\n\n## Definition of Done\n\n${criteria}\n## 1. Group\n\n${tasks}`);
}

test('gate open returns 0 when every box is checked', () => {
  const root = project();
  changeWithDod(root, 'feat-my-feature', '- [x] D1 A criterion. Verified by: `true`\n');
  assert.equal(flow(root, 'gate', 'open', 'feat-my-feature').code, 0);
});

test('gate open returns 2 for an open D<n> criterion and names it', () => {
  const root = project();
  changeWithDod(root, 'feat-my-feature', '- [ ] D1 A criterion. Verified by: `true`\n');
  const run = flow(root, 'gate', 'open', 'feat-my-feature');
  assert.equal(run.code, 2);
  assert.match(run.out, /D1 A criterion/);
});

test('gate open returns 2 for an open task, and 2 without tasks.md', () => {
  const root = project();
  changeWithDod(root, 'feat-my-feature', '- [x] D1 A criterion. Verified by: `true`\n', '- [ ] 1.1 To do.\n');
  assert.equal(flow(root, 'gate', 'open', 'feat-my-feature').code, 2);
  assert.equal(flow(root, 'gate', 'open', 'unknown').code, 2);
});

test('gate replay returns 0 when each command passes, boxes open or checked', () => {
  const root = project();
  changeWithDod(root, 'feat-my-feature', '- [ ] D1 Open. Verified by: `true`\n- [x] D2 Checked. Verified by: `true`\n');
  const run = flow(root, 'gate', 'replay', 'feat-my-feature');
  assert.equal(run.code, 0, run.out);
  assert.match(readFileSync(join(root, 'openspec/changes/feat-my-feature/tasks.md'), 'utf8'), /\[ \] D1/, 'the replay checks nothing');
});

test('gate replay returns 30 when the command of a checked criterion fails, and names the criterion', () => {
  const root = project();
  changeWithDod(root, 'feat-my-feature', '- [x] D1 Checked but wrong. Verified by: `false`\n');
  const run = flow(root, 'gate', 'replay', 'feat-my-feature');
  assert.equal(run.code, 30);
  assert.match(run.out, /D1/);
});

test('gate archive returns 30 while the change is not under openspec/changes/archive/', () => {
  const root = project();
  const run = flow(root, 'gate', 'archive', 'existing');
  assert.equal(run.code, 30);
  assert.match(run.out, /archive/);
});

test('gate archive returns 30 when the directory of the change still exists', () => {
  const root = project();
  mkdirSync(join(root, 'openspec/changes/archive/2026-10-26-existing'), { recursive: true });
  const run = flow(root, 'gate', 'archive', 'existing');
  assert.equal(run.code, 30);
  assert.match(run.out, /still exists/);
});

test('gate scope archive accepts openspec/ and accept is limited to the directory of the change', () => {
  const root = project();
  dirty(root, 'openspec/changes/archive/2026-10-26-existing/proposal.md', 'openspec/specs/cap/spec.md');
  assert.equal(flow(root, 'gate', 'scope', 'archive', 'existing').code, 0);
  assert.equal(flow(root, 'gate', 'scope', 'accept', 'existing').code, 30);
});

test('init archive and accept need an existing change', () => {
  const root = project();
  assert.equal(flow(root, 'init', 'archive', 'unknown').code, 2);
  assert.equal(flow(root, 'init', 'accept', 'unknown').code, 2);
  assert.equal(flow(root, 'init', 'accept', 'existing').code, 0);
});

test('commit accept has its message', () => {
  const root = project();
  dirty(root, 'openspec/changes/existing/acceptance.yaml');
  assert.equal(flow(root, 'commit', 'accept', 'existing').code, 0);
  assert.equal(lastMessage(root).trim(), 'docs(openspec): accept change existing');
});

test('accept writes reviewer, date, fingerprint and commit', () => {
  const root = project();
  changeWithDod(root, 'feat-my-feature', '- [x] D1 A criterion. Verified by: `true`\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'change');
  const run = flow(root, 'accept', 'feat-my-feature');
  assert.equal(run.code, 0, run.out);
  const text = readFileSync(join(root, 'openspec/changes/feat-my-feature/acceptance.yaml'), 'utf8');
  assert.match(text, /^reviewer: ".+"$/m);
  assert.match(text, /^date: \d{4}-\d{2}-\d{2}$/m);
  assert.match(text, /^fingerprint: [0-9a-f]{64}$/m);
  assert.match(text, new RegExp(`^commit: ${git(root, 'rev-parse', 'HEAD')}$`, 'm'));
});

test('accept and merge exit 2 when run from an agent step', () => {
  const root = project();
  for (const env of [{ ...ATTENDED, AWF_AGENT_STEP: '1' }, { ...process.env, CLAUDE_CODE_SESSION_ATTENDED: '0' }]) {
    for (const sub of ['accept', 'merge']) {
      const run = spawnSync('bash', [FLOW, sub, 'existing'], { cwd: root, encoding: 'utf8', env });
      assert.equal(run.status, 2, sub);
      assert.match(run.stdout + run.stderr, /agent step/);
    }
  }
});

test('merge merges the proposal branch into main with a merge commit', () => {
  const root = withGate(project());
  assert.equal(flow(root, 'init', 'update', 'existing').code, 0);
  const tree = join(root, '.worktrees/propose-existing');
  writeFileSync(join(tree, 'openspec/changes/existing/design.md'), '# design\n');
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'design');
  const run = spawnSync('bash', [FLOW, 'merge', 'existing'], { cwd: tree, encoding: 'utf8', env: ATTENDED });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(lastMessage(root).trim(), 'docs(existing): accept change existing');
  assert.equal(git(root, 'rev-list', '--parents', '-1', 'HEAD').split(' ').length, 3, 'two parents');
  assert.ok(existsSync(join(root, 'openspec/changes/existing/design.md')));
});

test('merge merges into main where main is checked out, when the main worktree is on another branch', () => {
  const root = withGate(project());
  assert.equal(flow(root, 'init', 'update', 'existing').code, 0);
  const tree = join(root, '.worktrees/propose-existing');
  writeFileSync(join(tree, 'openspec/changes/existing/design.md'), '# design\n');
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'design');
  git(root, 'switch', '-q', '-c', 'work');
  git(root, 'worktree', 'add', '-q', join(root, '.worktrees/main'), 'main');
  const run = spawnSync('bash', [FLOW, 'merge', 'existing'], { cwd: tree, encoding: 'utf8', env: ATTENDED });

  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(git(root, 'log', '-1', '--format=%s', 'main'), 'docs(existing): accept change existing');
  assert.equal(git(root, 'branch', '--show-current'), 'work');
});

test('merge exits 2 and says so when no worktree has main checked out', () => {
  const root = withGate(project());
  assert.equal(flow(root, 'init', 'update', 'existing').code, 0);
  git(root, 'switch', '-q', '-c', 'work');
  const run = flow(join(root, '.worktrees/propose-existing'), 'merge', 'existing');

  assert.equal(run.code, 2, run.out);
  assert.match(run.out, /no worktree has branch main checked out/);
});

test('merge returns 30 and leaves main unchanged when a gate step fails', () => {
  const root = withGate(project());
  assert.equal(flow(root, 'init', 'update', 'existing').code, 0);
  const tree = join(root, '.worktrees/propose-existing');
  mkdirSync(join(tree, 'api'), { recursive: true });
  writeFileSync(join(tree, 'api/a.php'), '<?php\n');
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'api');
  const before = git(root, 'rev-parse', 'HEAD');
  const env = { ...ATTENDED, MERGE_GATE_CMD_PHPSTAN: 'exit 1', MERGE_GATE_CMD_PSALM: 'true', MERGE_GATE_CMD_UNIT: 'true', MERGE_GATE_CMD_FUNCTIONAL: 'true' };
  const run = spawnSync('bash', [FLOW, 'merge', 'existing'], { cwd: tree, encoding: 'utf8', env });
  assert.equal(run.status, 30, run.stdout + run.stderr);
  assert.match(run.stderr, /step PHPSTAN failed/);
  assert.equal(git(root, 'rev-parse', 'HEAD'), before);
});

test('merge returns 2 when the proposal branch does not exist', () => {
  assert.equal(flow(project(), 'merge', 'existing').code, 2);
});

test('context lists the changes, the worktrees and the valid waivers', () => {
  const root = project();
  assert.equal(flow(root, 'waive', 'existing', 'review-ts', '--reason', 'trial').code, 0);
  const run = flow(root, 'context');
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /Changes in progress:\n {2}existing/);
  assert.match(run.out, /Worktrees:/);
  assert.match(run.out, /Valid waivers:\n {2}- \{change: existing, gate: review-ts/);
});

test('flow-accept runs no replay and goes through flow-gate', () => {
  const yaml = readFileSync(join(WORKFLOWS, 'flow-accept.yaml'), 'utf8');
  assert.doesNotMatch(yaml, /gate replay/);
  assert.match(yaml, /init:[\s\S]*?on_success: gate\n/);
  assert.match(yaml, /\n  gate:\n    type: call_workflow[\s\S]*?workflow: flow-gate\n/);
});

test('accept then merge accept a change whose Definition of Done would fail on replay', () => {
  const root = withGate(project());
  assert.equal(flow(root, 'init', 'propose', 'feat-my-feature').code, 0);
  const tree = join(root, '.worktrees/propose-feat-my-feature');
  changeWithDod(tree, 'feat-my-feature', '- [ ] D1 Code missing. Verified by: `false`\n', '- [ ] 1.1 To do.\n');
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'propose');
  const accept = flow(tree, 'accept', 'feat-my-feature');
  assert.equal(accept.code, 0, accept.out);
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'accept');
  const merge = flow(tree, 'merge', 'feat-my-feature');
  assert.equal(merge.code, 0, merge.out);
  assert.ok(existsSync(join(root, 'openspec/changes/feat-my-feature/acceptance.yaml')));
});

test('waive exits 2 from an agent step, names flow-waive and writes nothing', () => {
  const root = projectWithAuthor();
  for (const env of [{ ...ATTENDED, AWF_AGENT_STEP: '1' }, { ...process.env, CLAUDE_CODE_SESSION_ATTENDED: '0' }]) {
    const run = spawnSync('bash', [FLOW, 'waive', 'feat-my-feature', 'scope', '--reason', 'x'], { cwd: root, encoding: 'utf8', env });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /agent step[\s\S]*flow-waive/);
  }
  assert.equal(existsSync(registry(root)), false);
});

// flow-waive and flow-explore, run by awf in a throwaway repository. Skipped when awf is not installed.
const AWF_AVAILABLE = spawnSync('awf', ['--version'], { encoding: 'utf8' }).error === undefined;

function withEntryWorkflows(): string {
  const root = projectWithAuthor();
  mkdirSync(join(root, '.awf/workflows'), { recursive: true });
  mkdirSync(join(root, '.awf/scripts'), { recursive: true });
  for (const name of ['flow-waive', 'flow-explore']) writeFileSync(join(root, '.awf/workflows', `${name}.yaml`), readFileSync(join(WORKFLOWS, `${name}.yaml`)));
  for (const name of ['flow.sh', 'commands.sh']) writeFileSync(join(root, '.awf/scripts', name), readFileSync(join(dirname(FLOW), name)));
  writeFileSync(join(root, '.gitignore'), '.awf/\n');
  return root;
}

function awfRun(root: string, workflow: string, inputs: Record<string, string>) {
  const run = spawnSync('awf', ['run', workflow, '--output', 'buffered', ...Object.entries(inputs).flatMap(([name, value]) => ['--input', `${name}=${value}`])], { cwd: root, encoding: 'utf8', env: ATTENDED });
  return { status: run.status, out: run.stdout + run.stderr };
}

test('flow-waive records the waiver, with quotes and $( ) in the reason kept as text', { skip: !AWF_AVAILABLE }, () => {
  const root = withEntryWorkflows();
  const run = awfRun(root, 'flow-waive', { change: 'feat-my-feature', gate: 'scope', reason: 'it\'s slow; $(touch pwned)', days: '7' });

  assert.equal(run.status, 0, run.out);
  assert.match(run.out, /Waiver granted to feat-my-feature for gate scope until/);
  const line = readFileSync(registry(root), 'utf8');
  assert.match(line, /reason: "it's slow; \$\(touch pwned\)"/);
  assert.match(line, new RegExp(`expires: ${dayPlus(7)}`));
  assert.equal(existsSync(join(root, 'pwned')), false);
});

test('flow-waive fails on invalid input and gives the reason', { skip: !AWF_AVAILABLE }, () => {
  const root = withEntryWorkflows();
  const run = awfRun(root, 'flow-waive', { change: 'feat-my-feature', gate: 'scope', reason: 'x', days: '45' });

  assert.notEqual(run.status, 0);
  assert.match(run.out, /30 days at most/);
  assert.equal(existsSync(registry(root)), false);
});

test('flow-explore prints the context at start, and at finish names a file changed under openspec/', { skip: !AWF_AVAILABLE }, () => {
  const root = withEntryWorkflows();
  const start = awfRun(root, 'flow-explore', { step: 'start' });
  assert.equal(start.status, 0, start.out);
  assert.match(start.out, /Changes in progress:[\s\S]*existing/);

  assert.equal(awfRun(root, 'flow-explore', { step: 'finish' }).status, 0);
  dirty(root, 'openspec/changes/idea/proposal.md');
  const finish = awfRun(root, 'flow-explore', { step: 'finish' });
  assert.notEqual(finish.status, 0);
  assert.match(finish.out, /openspec\/changes\/idea\/proposal\.md/);
});

// ---- Run mode: a Susan run (NEXUS_AGENT_RUN_ID set) is a fresh clone positioned on main; no worktree, no "run again".

// A clone of `origin`, as a Susan run has it: every branch of the origin reachable, the clone on main.
function runClone(origin: string): string {
  const clone = mkdtempSync(join(tmpdir(), 'flow-run-'));
  roots.push(clone);
  rmSync(clone, { recursive: true, force: true });
  spawnSync('git', ['clone', '-q', origin, clone], { encoding: 'utf8' });
  return clone;
}

test('run mode: init propose switches the clone to a new docs/propose-<change> from main, without a worktree', () => {
  const clone = runClone(project());
  const run = flowEnv(clone, RUN, 'init', 'propose', 'feat-my-feature');
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /Run mode: branch docs\/propose-feat-my-feature checked out/);
  assert.equal(git(clone, 'branch', '--show-current'), 'docs/propose-feat-my-feature');
  assert.equal(existsSync(join(clone, '.worktrees')), false);
});

test('run mode: init propose exits 2 on a new change without type, and leaves the clone on main', () => {
  const clone = runClone(project());
  const run = flowEnv(clone, RUN, 'init', 'propose', 'export-timeout');
  assert.equal(run.code, 2, run.out);
  assert.equal(git(clone, 'branch', '--show-current'), 'main');
});

test('run mode: init update reads the change on a branch that exists only on the origin', () => {
  const origin = project();
  git(origin, 'switch', '-q', '-c', 'docs/propose-fresh');
  mkdirSync(join(origin, 'openspec/changes/fresh'), { recursive: true });
  writeFileSync(join(origin, 'openspec/changes/fresh/proposal.md'), '# fresh\n');
  git(origin, 'add', '-A');
  git(origin, 'commit', '-q', '-m', 'fresh');
  git(origin, 'switch', '-q', 'main');
  const clone = runClone(origin);
  const run = flowEnv(clone, RUN, 'init', 'update', 'fresh');
  assert.equal(run.code, 0, run.out);
  assert.equal(git(clone, 'branch', '--show-current'), 'docs/propose-fresh');
  assert.ok(existsSync(join(clone, 'openspec/changes/fresh/proposal.md')));
});

test('run mode: init update of an unknown change exits 2 and names the available changes', () => {
  const clone = runClone(project());
  const run = flowEnv(clone, RUN, 'init', 'update', 'unknown');
  assert.equal(run.code, 2);
  assert.match(run.out, /not in openspec\/changes/);
  assert.match(run.out, /existing/);
  assert.equal(existsSync(join(clone, '.worktrees')), false);
});

test('run mode: init propose of a change that already exists exits 2', () => {
  const clone = runClone(project());
  assert.equal(flowEnv(clone, RUN, 'init', 'propose', 'existing').code, 2);
});

test('run mode: switch moves the clone to change/<change>, and refuses outside a run', () => {
  const clone = runClone(project());
  const outside = flow(clone, 'switch', 'change/existing');
  assert.equal(outside.code, 2);
  assert.match(outside.out, /NEXUS_AGENT_RUN_ID/);
  const run = flowEnv(clone, RUN, 'switch', 'change/existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(git(clone, 'branch', '--show-current'), 'change/existing');
  assert.equal(flowEnv(clone, RUN, 'switch', 'Not A Branch').code, 2);
});

test('run mode: merge leaves main untouched and says that a person merges the branch', () => {
  const clone = runClone(withGate(project()));
  assert.equal(flowEnv(clone, RUN, 'init', 'update', 'existing').code, 0);
  writeFileSync(join(clone, 'note.md'), 'x\n');
  git(clone, 'add', '-A');
  git(clone, 'commit', '-q', '-m', 'note');
  const before = git(clone, 'rev-parse', 'main');
  const run = flowEnv(clone, RUN, 'merge', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /not merged into main/);
  assert.equal(git(clone, 'rev-parse', 'main'), before);
});

// ---- Missing decision: the drafting agent writes .awf/status/missing-decision.md, and the workflow stops before the gates.

const DECISION = 'Decision: the export format';
const QUESTION = 'Question: CSV or JSON?';

function decision(content?: string, env: Record<string, string> = {}) {
  const root = project();
  mkdirSync(join(root, '.awf/status'), { recursive: true });
  if (content !== undefined) writeFileSync(join(root, '.awf/status/missing-decision.md'), content);
  const run = spawnSync('bash', [FLOW, 'decision'], { cwd: root, encoding: 'utf8', env: { ...ATTENDED, ...env } });
  return { code: run.status, stdout: run.stdout, stderr: run.stderr };
}

test('decision returns 0 and prints nothing without the file, or with a file of white space', () => {
  for (const content of [undefined, '', ' \n\t\n']) assert.deepEqual(decision(content), { code: 0, stdout: '', stderr: '' }, JSON.stringify(content));
});

test('decision returns 3 with the text of the file on stderr, then asks to run again in this folder', () => {
  const run = decision(`${DECISION}\n${QUESTION}\n`);
  assert.equal(run.code, 3, run.stderr);
  assert.equal(run.stdout, '');
  assert.ok(run.stderr.includes(`${DECISION}\n${QUESTION}\n`), run.stderr);
  assert.match(run.stderr.split(QUESTION)[1], /in this folder/);
});

test('run mode: decision returns 3 with the text of the file on stderr, then asks for a new run', () => {
  const run = decision(`${DECISION}\n${QUESTION}\n`, RUN);
  assert.equal(run.code, 3, run.stderr);
  assert.ok(run.stderr.includes(`${DECISION}\n${QUESTION}\n`), run.stderr);
  assert.match(run.stderr.split(QUESTION)[1], /new run/);
  assert.doesNotMatch(run.stderr, /in this folder/);
});

// flow-propose with a fake `claude`, in the default output of awf: only the message of the final state is shown.
// The fake adds a line to `calls`, and one to `stale` when it starts with a decision file already there.
function draft({ writes = '', leftover = '', env = {} }: { writes?: string; leftover?: string; env?: Record<string, string> }) {
  const pack = join(dirname(FLOW), '..');
  const root = project();
  const file = join(root, '.awf/status/missing-decision.md');
  const lines = (name: string) => (existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8').trim().split('\n').length : 0);
  for (const dir of ['scripts', 'skills', 'prompts']) cpSync(join(pack, dir), join(root, '.awf', dir), { recursive: true });
  for (const workflow of ['flow-propose', 'flow-gate', 'flow-commit']) cpSync(join(pack, 'workflows', `${workflow}.yaml`), join(root, `.awf/workflows/${workflow}.yaml`));
  mkdirSync(join(root, '.awf/status'), { recursive: true });
  if (leftover) writeFileSync(file, leftover);
  mkdirSync(join(root, 'bin'));
  const answer = writes ? `cat > '${file}' <<'DECISION_END'\n${writes}\nDECISION_END\n` : '';
  writeFileSync(join(root, 'bin/claude'), `#!/usr/bin/env bash\necho call >> '${join(root, 'calls')}'\n[ ! -e '${file}' ] || echo stale >> '${join(root, 'stale')}'\n${answer}echo done\n`, { mode: 0o755 });
  git(root, 'switch', '-q', '-c', 'docs/propose-feat-my-feature');
  const before = git(root, 'rev-parse', 'HEAD');
  const run = spawnSync('awf', ['run', 'flow-propose', '--input', 'change=feat-my-feature'], { cwd: root, encoding: 'utf8', timeout: 180_000, env: { ...ATTENDED, ...env, PATH: `${join(root, 'bin')}:${process.env.PATH}` } });
  return { root, before, status: run.status, out: run.stdout + run.stderr, calls: lines('calls'), stale: lines('stale'), report: report(root, 'propose') };
}

function stopsOnDecision(run: ReturnType<typeof draft>): void {
  assert.notEqual(run.status, 0, run.out);
  assert.equal(run.calls, 1, 'one agent step, no fix agent');
  assert.equal(run.report.phase, 'agent', JSON.stringify(run.report));
  assert.equal(run.report.attempts, 0);
  assert.equal(run.report.status, 'failed');
  assert.equal(existsSync(join(run.root, '.awf/status/flow-gate.log')), false, 'no gate runs');
  assert.ok(run.out.includes(DECISION), run.out);
  assert.ok(run.out.includes(QUESTION), run.out);
}

test('flow-propose: a drafting agent that reports a missing decision stops the workflow before the gates, with both lines in its message', { skip: !AWF_AVAILABLE }, () => {
  stopsOnDecision(draft({ writes: `${DECISION}\n${QUESTION}` }));
});

test('run mode: flow-propose stops on a missing decision with the same report, asks for a new run and commits nothing', { skip: !AWF_AVAILABLE }, () => {
  const run = draft({ writes: `${DECISION}\n${QUESTION}`, env: RUN });
  stopsOnDecision(run);
  assert.match(run.out, /new run/);
  assert.equal(git(run.root, 'rev-parse', 'HEAD'), run.before);
});

test('flow-propose removes the missing decision of an earlier run before the agent starts, then runs the gates', { skip: !AWF_AVAILABLE }, () => {
  const run = draft({ leftover: `${DECISION}\n${QUESTION}\n` });
  assert.equal(run.stale, 0, 'the agent starts without the file of the earlier run');
  assert.equal(run.report.phase, 'gate', JSON.stringify(run.report));
});

// The check of the waiver registry comes first: an agent that also changes the registry ends with the phase gate.
for (const name of ['propose', 'update']) {
  test(`flow-${name} checks the waiver registry, then the missing decision, then runs the gates`, () => {
    const text = readFileSync(join(WORKFLOWS, `flow-${name}.yaml`), 'utf8');
    assert.match(block(text, 'init').split('git branch --show-current')[0], /^ +rm -f .*\.awf\/status\/missing-decision\.md/m);
    assert.match(block(text, 'agent_check'), /flow\.sh fingerprint check/);
    assert.match(block(text, 'agent_check'), /^ {4}on_success: decision$/m);
    assert.match(block(text, 'agent_check'), /^ {4}on_failure: report_gate$/m);
    assert.match(block(text, 'decision'), /flow\.sh decision$/m);
    assert.match(block(text, 'decision'), /^ {4}on_success: gate_loop$/m);
    assert.match(block(text, 'decision'), /^ {4}on_failure: report_decision$/m);
    assert.match(block(text, 'report_decision'), new RegExp(`flow\\.sh report ${name} \\{\\{\\.inputs\\.change\\}\\} agent 0 failed$`, 'm'));
    assert.match(block(text, 'report_decision'), /\{\{\.states\.decision\.Stderr\}\}/);
  });
}

// An instruction file of the drafting agent on one line, so that a line break in it does not change a check.
const instructions = (path: string) => readFileSync(join(WORKFLOWS, '..', path), 'utf8').replace(/\s+/g, ' ');

test('the instructions of the drafting agent say how to report a missing decision, and none asks to stop without the file', () => {
  const parts = ['.awf/status/missing-decision.md', 'Decision:', 'Question:', 'empty', 'contradicts', 'structuring choice'];
  const files = ['prompts/flow-agent.md', 'skills/openspec-writer/SKILL.md', 'skills/openspec-propose/SKILL.md', 'skills/openspec-update-change/SKILL.md'];
  const missing = files.flatMap((path) => parts.filter((part) => !instructions(path).includes(part)).map((part) => `${path}: ${part}`));
  assert.deepEqual(missing, []);

  const stops: [string, string][] = [
    ['prompts/flow-agent.md', 'If the request is empty or contradicts the existing change, stop and say what is missing instead of guessing.'],
    ['skills/openspec-writer/SKILL.md', 'If the input is ambiguous or the existing change contradicts the request, stop and say what is missing instead of guessing.'],
  ];
  for (const [path, sentence] of stops) assert.ok(!instructions(path).includes(sentence), `${path} still holds: ${sentence}`);
  assert.ok(instructions('skills/openspec-writer/SKILL.md').includes('except `missing-decision.md`'), 'the writer profile must allow this file under .awf/status/');
  assert.ok(instructions('skills/openspec-propose/SKILL.md').includes('replaces asking the user'), 'openspec-propose must say that the file replaces asking the user');
});

test('the procedure of an update asks the user or waits for a confirmation only outside flow-update', () => {
  const skill = instructions('skills/openspec-update-change/SKILL.md');
  const replacements: [current: string, next: string][] = [
    ['If vague or ambiguous you MUST prompt for available changes.', 'Outside `flow-update`, if vague or ambiguous you MUST prompt for available changes.'],
    ['and ask the user to select one', 'and, outside `flow-update`, ask the user to select one'],
    ['Write only after the user confirms.', 'Outside `flow-update`, write only after the user confirms.'],
    ['Confirm every edit with the user before writing.', 'Outside `flow-update`, confirm every edit with the user before writing.'],
    ["If the request changes the change's *intent* rather than refining it, recommend starting fresh", "Outside `flow-update`, if the request changes the change's *intent* rather than refining it, recommend starting fresh"],
  ];
  assert.deepEqual(replacements.map(([current]) => current).filter((text) => skill.includes(text)), [], 'instructions not limited to a use outside flow-update');
  assert.deepEqual(replacements.map(([, next]) => next).filter((text) => !skill.includes(text)), [], 'instructions missing from the skill');
  assert.ok(skill.includes('replaces asking the user'), 'the skill must say that the file replaces asking the user');
});

// ---- Update of the proposal branch: init brings the base branch into docs/propose-<change>, except for accept and in a run.

const BRANCH = 'docs/propose-existing';
const TREE = '.worktrees/propose-existing';
const REVIEW = ['openspec/changes/existing/egm-review.json', 'openspec/changes/existing/egm-review.md'];

// Commits this file alone (`git add -A` at the root would add the worktrees) and returns the commit.
function commitFile(cwd: string, file: string, content = 'x\n'): string {
  writeFileSync(join(cwd, file), content);
  git(cwd, 'add', '--', file);
  git(cwd, 'commit', '-q', '-m', file);
  return git(cwd, 'rev-parse', 'HEAD');
}

// notes.md on main, then the proposal branch of "existing" in its worktree, at the commit of main.
function proposal(): { root: string; tree: string } {
  const root = project();
  commitFile(root, 'notes.md', 'base\n');
  git(root, 'worktree', 'add', '-q', '-b', BRANCH, TREE, 'main');
  return { root, tree: join(root, TREE) };
}

// The same line of notes.md changed on main and on the proposal branch.
function conflict(): { root: string; tree: string } {
  const { root, tree } = proposal();
  commitFile(tree, 'notes.md', 'proposal\n');
  commitFile(root, 'notes.md', 'main\n');
  return { root, tree };
}

const tip = (cwd: string, ref = BRANCH) => git(cwd, 'rev-parse', ref);
const uncommitted = (tree: string) => git(tree, 'status', '--porcelain', '--untracked-files=all');
const filesOf = (cwd: string, commit: string) => git(cwd, 'show', '--name-only', '--format=', commit).split('\n');
const mergeHead = (tree: string) => git(tree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD');

test('init sync moves a proposal branch already merged to the commit of main, without a merge commit', () => {
  const { root, tree } = proposal();
  commitFile(tree, 'proposal.md');
  git(root, 'merge', '-q', '--no-ff', '--no-edit', BRANCH);
  const main = commitFile(root, 'later.md');
  git(root, 'config', 'merge.ff', 'false');
  assert.notEqual(tip(root), main);
  const run = flow(root, 'init', 'sync', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(tip(root), main);
  assert.ok(existsSync(join(tree, 'later.md')));
});

test('init update merges main into a proposal branch that has its own commits', () => {
  const { root, tree } = proposal();
  const before = commitFile(tree, 'proposal.md');
  const main = commitFile(root, 'later.md');
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(git(root, 'show', '-s', '--format=%P', BRANCH), `${before} ${main}`);
  assert.ok(existsSync(join(tree, 'proposal.md')));
  assert.ok(existsSync(join(tree, 'later.md')));
});

test('init update creates the worktree of an existing branch behind main with the latest commit of main', () => {
  const root = project();
  git(root, 'branch', BRANCH);
  const main = commitFile(root, 'later.md');
  assert.notEqual(tip(root), main);
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(tip(root), main);
  assert.ok(existsSync(join(root, TREE, 'later.md')));
});

test('init update does not move a proposal branch up to date', () => {
  const { root, tree } = proposal();
  const before = commitFile(tree, 'proposal.md');
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(tip(root), before);
});

test('init accept takes a proposal branch behind main as it is, with the files of a review uncommitted', () => {
  const { root, tree } = proposal();
  const main = commitFile(root, 'later.md');
  dirty(tree, ...REVIEW);
  const [before, status] = [tip(root), uncommitted(tree)];
  assert.notEqual(before, main);
  const run = flow(root, 'init', 'accept', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(tip(root), before);
  assert.equal(uncommitted(tree), status);
});

test('init update commits the files of a review alone, then merges main', () => {
  const { root, tree } = proposal();
  const before = tip(root);
  const main = commitFile(root, 'later.md');
  dirty(tree, ...REVIEW);
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.notEqual(tip(root), before, 'the branch must receive the review and main');
  assert.equal(tip(root, `${BRANCH}^2`), main);
  assert.equal(tip(root, `${BRANCH}^1^`), before, 'one commit for the review, before the merge');
  assert.deepEqual(filesOf(root, `${BRANCH}^1`), REVIEW);
  assert.equal(uncommitted(tree), '');
  assert.ok(existsSync(join(tree, 'later.md')));
});

test('init update aborts the merge of main on a conflict, and names the branch, the files and the merge to do by hand', () => {
  const { root, tree } = conflict();
  const before = tip(root);
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 2, run.out);
  assert.ok(run.out.includes(BRANCH), run.out);
  assert.match(run.out, /Files in conflict: notes\.md/);
  assert.match(run.out, /git merge main/);
  assert.equal(tip(root), before);
  assert.equal(mergeHead(tree), '');
  assert.equal(uncommitted(tree), '');
});

test('init update keeps the commit of a review when the merge of main then conflicts', () => {
  const { root, tree } = conflict();
  const before = tip(root);
  dirty(tree, ...REVIEW);
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 2, run.out);
  assert.equal(tip(root, `${BRANCH}^`), before, 'one more commit on the branch');
  assert.deepEqual(filesOf(root, BRANCH), REVIEW);
  assert.equal(mergeHead(tree), '');
  assert.equal(uncommitted(tree), '');
});

test('init update exits 2 on uncommitted files other than those of a review behind main, and commits nothing', () => {
  const { root, tree } = proposal();
  commitFile(root, 'later.md');
  dirty(tree, 'draft.md', ...REVIEW);
  const [before, status] = [tip(root), uncommitted(tree)];
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 2, run.out);
  assert.match(run.out, /worktree \.worktrees\/propose-existing has uncommitted changes/);
  assert.match(run.out, /Commit or remove them/);
  assert.equal(tip(root), before);
  assert.equal(uncommitted(tree), status);
});

test('init update leaves the files of a review uncommitted on a proposal branch up to date', () => {
  const { root, tree } = proposal();
  dirty(tree, ...REVIEW);
  const [before, status] = [tip(root), uncommitted(tree)];
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(tip(root), before);
  assert.equal(uncommitted(tree), status);
});

test('init update exits 2 when main has archived the change that the old worktree still holds', () => {
  const { root, tree } = proposal();
  mkdirSync(join(root, 'openspec/changes/archive'));
  git(root, 'mv', 'openspec/changes/existing', 'openspec/changes/archive/2026-01-01-existing');
  git(root, 'commit', '-q', '-m', 'archive');
  assert.ok(existsSync(join(tree, 'openspec/changes/existing')));
  assert.notEqual(tip(root), tip(root, 'main'));
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 2, run.out);
  assert.match(run.out, /no longer in openspec\/changes/);
  assert.equal(tip(root), tip(root, 'main'));
});

test('init update exits 2 when the worktree of the change is on another branch, and names it', () => {
  const { root, tree } = proposal();
  git(tree, 'switch', '-q', '-c', 'other');
  commitFile(root, 'later.md');
  const before = [tip(root, 'other'), tip(root)];
  const run = flow(root, 'init', 'update', 'existing');
  assert.equal(run.code, 2, run.out);
  assert.match(run.out, /is on other\b/);
  assert.deepEqual([tip(root, 'other'), tip(root)], before);
});

test('init update exits 2 when the base branch does not exist, and names it', () => {
  const { root } = proposal();
  const before = tip(root);
  const run = flowEnv(root, { BASE_BRANCH: 'nope' }, 'init', 'update', 'existing');
  assert.equal(run.code, 2, run.out);
  assert.match(run.out, /base branch nope does not exist/);
  assert.equal(tip(root), before);
});

test('run mode: init update takes a proposal branch behind main as it is', () => {
  const origin = project();
  git(origin, 'branch', BRANCH);
  const main = commitFile(origin, 'later.md');
  const before = tip(origin);
  assert.notEqual(before, main);
  const clone = runClone(origin);
  const run = flowEnv(clone, RUN, 'init', 'update', 'existing');
  assert.equal(run.code, 0, run.out);
  assert.equal(git(clone, 'branch', '--show-current'), BRANCH);
  assert.equal(tip(clone), before);
});

// awf shows no step output by default: the final message carries what init wrote on stderr.
test('flow-propose, flow-update, flow-sync, flow-archive and flow-resolve end their input failure message with the stderr of init', () => {
  const states = [['propose', 'report_input'], ['update', 'report_input'], ['sync', 'report_input'], ['archive', 'report_input'], ['resolve', 'init']];
  const missing = states.filter(([name, state]) =>
    !/^ {4}on_failure: \{message: ".+\\n\{\{\.states\.init\.Stderr\}\}", status: 2\}$/m.test(block(readFileSync(join(WORKFLOWS, `flow-${name}.yaml`), 'utf8'), state)));
  assert.deepEqual(missing.map(([name, state]) => `flow-${name}: ${state}`), []);
});

test('flow-update stopped by a conflict with main names the file in conflict, in awf\'s default silent output', { skip: !AWF_AVAILABLE }, () => {
  const { root } = conflict();
  for (const dir of ['scripts', 'skills', 'prompts']) cpSync(join(WORKFLOWS, '..', dir), join(root, '.awf', dir), { recursive: true });
  for (const workflow of ['flow-update', 'flow-gate', 'flow-commit']) cpSync(join(WORKFLOWS, `${workflow}.yaml`), join(root, `.awf/workflows/${workflow}.yaml`));
  const before = tip(root);
  const run = spawnSync('awf', ['run', 'flow-update', '--input', 'change=existing'], { cwd: root, encoding: 'utf8', timeout: 180_000, env: ATTENDED });
  const out = run.stdout + run.stderr;

  assert.notEqual(run.status, 0, out);
  assert.equal(JSON.parse(readFileSync(join(root, '.awf/status/flow-update.json'), 'utf8')).phase, 'input', out);
  assert.equal(tip(root), before);
  assert.ok(out.includes('notes.md'), out);
});
