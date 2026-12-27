import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mine.mjs');

function setup(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mine-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const vault = path.join(home, 'vault');
  const run = (args, input) =>
    spawnSync(process.execPath, [CLI, ...args], {
      encoding: 'utf8',
      input,
      env: { ...process.env, HOME: home, USERPROFILE: home, MINE_HOME: vault },
    });
  const context = () => fs.readFileSync(path.join(vault, 'context.md'), 'utf8');
  return { home, vault, run, context };
}

test('thoughts are saved word for word, compiled and searchable, Bangla included', (t) => {
  const { run, context } = setup(t);
  run(['init']);
  assert.equal(run(['think', 'আমি নিজের সিস্টেম বানাবো', '--tag', 'idea', '--pin']).status, 0);
  run(['think', '-'], 'Ship small.\n\n---\nThen again.');
  run(['think', 'same']);
  run(['think', 'same']);
  assert.match(run(['compile']).stdout, /4 thoughts/);
  assert.match(context(), /## Core thoughts\n\n\*\*[\d-]+\*\* \[idea\] আমি নিজের সিস্টেম বানাবো/);
  assert.match(context(), /Ship small\.\n\n---\nThen again\./);
  assert.match(run(['find', 'সিস্টেম']).stdout, /thoughts/);
});

test('init keeps existing files and template comments stay out of the context', (t) => {
  const { run, vault, context } = setup(t);
  run(['init']);
  fs.writeFileSync(path.join(vault, 'me.md'), 'I build things.\n');
  run(['init']);
  run(['compile']);
  assert.match(context(), /## Me\n\nI build things\./);
  assert.doesNotMatch(context(), /## Voice|<!--/);
});

test('old thoughts are dropped with a count, pinned ones never are', (t) => {
  const { run, vault, context } = setup(t);
  run(['init']);
  const add = (day, pin, body) =>
    fs.writeFileSync(
      path.join(vault, 'thoughts', `${day}.md`),
      `---\ndate: ${day}\ntags: \npin: ${pin}\n---\n\n${body}\n`,
    );
  add('2020-01-01', true, 'PINNED');
  add('2020-01-02', false, 'OLD');
  add('2020-01-03', false, 'x'.repeat(11_990));
  run(['compile']);
  assert.match(context(), /PINNED/);
  assert.doesNotMatch(context(), /OLD/);
  assert.match(context(), /\(1 older not shown\)/);
});

test("scan counts only the author's commits", (t) => {
  const { run, home, vault } = setup(t);
  run(['init']);
  const repo = path.join(home, 'demo');
  fs.mkdirSync(repo);
  const git = (...args) =>
    execFileSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
  git('init');
  for (const [name, message] of [
    ['Me', 'Add login'],
    ['Other', 'Not mine'],
  ]) {
    git(
      '-c',
      `user.name=${name}`,
      '-c',
      `user.email=${name}@x.test`,
      'commit',
      '--allow-empty',
      '-m',
      message,
    );
  }
  assert.equal(run(['scan', repo, '--author', 'me@x.test']).status, 0);
  const summary = fs.readFileSync(path.join(vault, 'repos', 'demo.md'), 'utf8');
  assert.match(summary, /1 commits by me/);
  assert.match(summary, /Add login/);
  assert.doesNotMatch(summary, /Not mine|x\.test/);
});

test('slop flags phrases in English and Bangla but not parts of words', (t) => {
  const { run } = setup(t);
  const bad = run(['slop', '-'], 'It’s not just fast.\nএটি গুরুত্বপূর্ণ ভূমিকা পালন করে।');
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /1:1 .*\n2:\d+ /);
  assert.equal(run(['slop', '-'], 'We unlocked the door and fixed the bug.').status, 0);
});

test('connect updates its own block, and refuses git repos and foreign skills', (t) => {
  const { run, home } = setup(t);
  run(['init']);
  const file = path.join(home, 'AGENTS.md');
  fs.writeFileSync(file, 'keep above\n');
  run(['connect', file]);
  fs.appendFileSync(file, 'keep below\n');
  run(['think', 'fresh']);
  run(['connect', file]);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^keep above[\s\S]*fresh[\s\S]*keep below\n$/);
  assert.equal(text.split('mine:start').length, 2);

  assert.equal(run(['connect', 'claude']).status, 0);
  assert.equal(run(['connect', 'claude']).status, 0);
  const slop = path.join(home, '.claude', 'skills', 'anti-slop');
  assert.ok(fs.existsSync(path.join(slop, 'tells.json')));
  fs.rmSync(path.join(slop, '.mine'));
  assert.equal(run(['connect', 'claude']).status, 2);

  const repo = path.join(home, 'repo');
  execFileSync('git', ['init', repo], { stdio: 'ignore' });
  assert.equal(run(['connect', path.join(repo, 'AGENTS.md')]).status, 2);
  assert.ok(!fs.existsSync(path.join(repo, 'AGENTS.md')));
});
