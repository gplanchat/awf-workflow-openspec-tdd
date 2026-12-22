import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));

// Stands for a suite that the gate runs: it imports the isolation, then starts one child without `env` and one that
// sets TDD_BASE itself. Each child prints the environment it received.
const SUITE = `
import ${JSON.stringify(new URL('./test-env.mts', import.meta.url).href)};
import { spawnSync } from 'node:child_process';
const print = ['-p', 'JSON.stringify(process.env)'];
const inherited = spawnSync(process.execPath, print, { encoding: 'utf8' }).stdout;
const overridden = spawnSync(process.execPath, print, { encoding: 'utf8', env: { ...process.env, TDD_BASE: 'HEAD' } }).stdout;
console.log(JSON.stringify({ inherited: JSON.parse(inherited), overridden: JSON.parse(overridden) }));
`;

function childEnvironments(): Record<'inherited' | 'overridden', Record<string, string>> {
  const suite = spawnSync(process.execPath, ['--input-type=module', '-e', SUITE], {
    encoding: 'utf8',
    env: { ...process.env, TDD_BASE: 'inherited', TDD_SLICE: '1.1', AWF_AGENT_STEP: '1', PACK_TEST_KEEP: '1' },
  });
  assert.equal(suite.status, 0, suite.stderr);
  return JSON.parse(suite.stdout);
}

test('isolation: the variables inherited from the gate do not reach a child process', () => {
  const { inherited } = childEnvironments();

  assert.deepEqual(Object.keys(inherited).filter((name) => /^(TDD_|AWF_AGENT_STEP$)/.test(name)), []);
});

test('isolation: another variable reaches the child process', () => {
  assert.equal(childEnvironments().inherited.PACK_TEST_KEEP, '1');
});

test('isolation: a variable set by the test reaches the child process', () => {
  assert.equal(childEnvironments().overridden.TDD_BASE, 'HEAD');
});

test('isolation: each suite that starts a child process imports test-env.mts', () => {
  const missing = readdirSync(SCRIPTS)
    .filter((file) => file.endsWith('.test.mts') && file !== 'test-env.test.mts')
    .filter((file) => {
      const source = readFileSync(join(SCRIPTS, file), 'utf8');
      return source.includes('node:child_process') && !/^import '\.\/test-env\.mts';$/m.test(source);
    });

  assert.deepEqual(missing, []);
});
