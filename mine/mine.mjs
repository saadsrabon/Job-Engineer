#!/usr/bin/env node
// Mine: a portable personal harness. One file, no dependencies, Node 20+.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const VAULT = path.resolve(process.env.MINE_HOME || path.join(ROOT, 'vault'));
const ANTI_SLOP = path.join(ROOT, 'skills', 'anti-slop');
const THOUGHT_BUDGET = 12_000; // characters of unpinned thoughts in the compiled context
const START = '<!-- mine:start -->';
const END = '<!-- mine:end -->';

const HELP = `mine - your thoughts and work, compiled for any AI tool

  init                       create the vault
  think "text" [--tag a,b] [--pin]   save a thought ("-" reads stdin)
  work "text" [--tag a,b]    log something you did
  scan <repo> [--author x]   summarise your commits in a git repo
  find <words>               search everything
  slop <file>                flag AI-sounding phrases ("-" reads stdin)
  compile                    build context.md from the vault
  connect claude             install as Claude Code skills on this computer
  connect <file>             write the context into another tool's instruction file

Vault: ${VAULT}  (change with MINE_HOME)`;

const TEMPLATES = {
  'me.md': `<!-- Who you are, what you are building, how you like to work. Comments like this are not compiled. -->\n`,
  'voice.md': `<!-- Paste 3 to 5 things you really wrote (posts, messages, any language). AI tools copy your style from these. -->\n`,
  'rules.md': `<!-- Standing instructions for any AI working with you, one per line. -->\n`,
};

class UserError extends Error {}
const fail = (message) => {
  throw new UserError(message);
};
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const inVault = (...parts) => path.join(VAULT, ...parts);
const needVault = () => fs.existsSync(VAULT) || fail('No vault yet. Run: node mine.mjs init');
const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 256 * 1024 * 1024,
  }).trim();

function init() {
  for (const dir of ['thoughts', 'work', 'repos']) fs.mkdirSync(inVault(dir), { recursive: true });
  for (const [name, body] of Object.entries(TEMPLATES)) {
    if (!fs.existsSync(inVault(name))) fs.writeFileSync(inVault(name), body);
  }
  console.log(`Vault ready: ${VAULT}\nFill in me.md, voice.md and rules.md first.`);
}

function save(folder, words, { tag, pin }) {
  needVault();
  const text = (words.join(' ') === '-' ? fs.readFileSync(0, 'utf8') : words.join(' ')).trim();
  if (!text) fail('Nothing to save.');
  const date = new Date().toISOString();
  const slug = (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || ['note']).slice(0, 5).join('-');
  const base = `${date.slice(0, 19).replace(/:/g, '')}-${[...slug].slice(0, 40).join('')}`;
  const tags = (tag || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const head = ['---', `date: ${date}`, `tags: ${tags.join(', ')}`, `pin: ${Boolean(pin)}`, '---'];
  fs.mkdirSync(inVault(folder), { recursive: true });
  for (let n = 1; ; n++) {
    const file = inVault(folder, `${base}${n > 1 ? `-${n}` : ''}.md`);
    try {
      fs.writeFileSync(file, `${head.join('\n')}\n\n${text}\n`, { flag: 'wx' });
      return console.log(`Saved ${file}`);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

function notes(folder) {
  const dir = inVault(folder);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .reverse()
    .map((name) => {
      const raw = read(path.join(dir, name)).replace(/\r\n/g, '\n');
      const [, head = '', body = raw] = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) || [];
      const field = (key) => head.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'm'))?.[1].trim() || '';
      return {
        date: field('date').slice(0, 10),
        tags: field('tags'),
        pin: field('pin') === 'true',
        body: body.trim(),
      };
    });
}

function scan([target], { author }) {
  needVault();
  if (!target) fail('Which repo? Run: node mine.mjs scan <path>');
  let top;
  try {
    top = git(path.resolve(target), 'rev-parse', '--show-toplevel');
  } catch {
    fail(`Not a git repository: ${target}`);
  }
  let who = author;
  try {
    who ||= git(top, 'config', 'user.email');
  } catch {
    // no git identity configured
  }
  if (!who) fail('Git does not know who you are here. Add --author <name or email>.');

  let log = '';
  try {
    log = git(
      top,
      'log',
      '--no-merges',
      '--fixed-strings',
      '--regexp-ignore-case',
      `--author=${who}`,
      '--format=%as%x09%s',
    );
  } catch {
    fail(`No commits yet in ${top}`);
  }
  if (!log) fail(`No commits by "${who}" in ${top}. Try --author <name>.`);

  const commits = log.split('\n').map((line) => line.split('\t'));
  const dates = commits.map(([date]) => date).sort();
  const counts = {};
  for (const file of git(top, 'ls-files').split('\n')) {
    const ext = path.extname(file).slice(1);
    if (
      /^(tsx?|jsx?|mjs|py|go|rs|java|kt|swift|rb|php|cs|cpp|c|dart|vue|svelte|css|scss|html|sql|prisma)$/.test(
        ext,
      )
    ) {
      counts[ext] = (counts[ext] || 0) + 1;
    }
  }
  const types = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const about = read(path.join(top, 'README.md'))
    .split('\n')
    .map((line) => line.replace(/^>\s*/, '').trim())
    .find((line) => line && !/^(#|!|\[!|<|```|---)/.test(line));

  const name = path.basename(top);
  const out = [
    `### ${name}`,
    '',
    ...(about ? [about, ''] : []),
    `- ${commits.length} commits by me, ${dates[0]} to ${dates.at(-1)}`,
    ...(types.length ? [`- Files: ${types.map(([ext, n]) => `${ext} (${n})`).join(', ')}`] : []),
    '- Latest:',
    ...commits.slice(0, 10).map(([date, ...subject]) => `  - ${date} ${subject.join(' ')}`),
    '',
  ].join('\n');
  fs.mkdirSync(inVault('repos'), { recursive: true });
  fs.writeFileSync(inVault('repos', `${name}.md`), out);
  console.log(out);
}

function find(words) {
  needVault();
  const terms = words.map((word) => word.toLowerCase());
  if (!terms.length) fail('What should I look for?');
  let hits = 0;
  for (const name of fs.readdirSync(VAULT, { recursive: true })) {
    if (!name.endsWith('.md') || name === 'context.md') continue;
    const text = read(inVault(name));
    if (!terms.every((term) => text.toLowerCase().includes(term))) continue;
    hits++;
    const line = text.split('\n').find((l) => l.toLowerCase().includes(terms[0]));
    console.log(`${name}: ${line.trim().slice(0, 160)}`);
  }
  if (!hits) console.log('Nothing found.');
}

function slop([file]) {
  if (!file) fail('Which file? Run: node mine.mjs slop <file>');
  if (file !== '-' && !fs.existsSync(file)) fail(`No such file: ${file}`);
  const text = fs.readFileSync(file === '-' ? 0 : file, 'utf8').replace(/[‘’]/g, "'");
  const tells = JSON.parse(read(path.join(ANTI_SLOP, 'tells.json')));
  const own = read(inVault('tells.json')); // your own additions, same format
  if (own) tells.push(...JSON.parse(own));
  let hits = 0;
  text.split('\n').forEach((line, index) => {
    for (const { match, fix } of tells) {
      const pattern = new RegExp(`(?<![\\p{L}\\p{M}])(?:${match})(?![\\p{L}\\p{M}])`, 'giu');
      for (const found of line.matchAll(pattern)) {
        hits++;
        console.log(`${index + 1}:${found.index + 1}  "${found[0]}"  ->  ${fix}`);
      }
    }
  });
  console.log(
    hits ? `\n${hits} to look at.` : 'No listed phrases found. Still read it once yourself.',
  );
  if (hits) process.exitCode = 1;
}

function compile() {
  needVault();
  const section = (title, body) => (body.trim() ? `## ${title}\n\n${body.trim()}\n` : '');
  const page = (name) => read(inVault(name)).replace(/<!--[\s\S]*?-->/g, '');
  const show = (n) => `**${n.date}**${n.tags ? ` [${n.tags}]` : ''} ${n.body}`;

  const thoughts = notes('thoughts');
  const recent = [];
  let used = 0;
  const loose = thoughts.filter((n) => !n.pin);
  for (const note of loose) {
    used += show(note).length;
    if (used > THOUGHT_BUDGET && recent.length) break; // always show the newest, however long
    recent.push(note);
  }
  const left = loose.length - recent.length;
  const repoDir = inVault('repos');
  const repos = fs.existsSync(repoDir)
    ? fs
        .readdirSync(repoDir)
        .filter((n) => n.endsWith('.md'))
        .sort()
        .map((n) => read(path.join(repoDir, n)).trim())
    : [];

  const context = [
    '# My context\n\nWho I am, what I think and what I have made. Use it as background; my current request always comes first.\n',
    section('Me', page('me.md')),
    section('Rules', page('rules.md')),
    section('Voice', page('voice.md')),
    section(
      'Core thoughts',
      thoughts
        .filter((n) => n.pin)
        .map(show)
        .join('\n\n'),
    ),
    section(
      'Recent thoughts',
      recent.map(show).join('\n\n') + (left ? `\n\n(${left} older not shown)` : ''),
    ),
    section('Work log', notes('work').slice(0, 30).map(show).join('\n\n')),
    section('Projects', repos.join('\n\n')),
    section(
      'Writing',
      read(path.join(ANTI_SLOP, 'SKILL.md'))
        .replace(/^---\n[\s\S]*?\n---\n/, '')
        .replace(/^# .*\n/m, '')
        .replace(/^## /gm, '### '),
    ),
  ]
    .filter(Boolean)
    .join('\n');
  fs.writeFileSync(inVault('context.md'), context);
  console.log(
    `Compiled ${thoughts.length} thoughts and ${repos.length} projects into ${inVault('context.md')}`,
  );
  return context;
}

function connect([target], { force }) {
  if (!target) fail('Connect to what? Use: connect claude, or connect <file>');
  const context = compile();
  if (target === 'claude') {
    const skills = path.join(os.homedir(), '.claude', 'skills');
    const mine = path.join(skills, 'mine');
    const slopDir = path.join(skills, 'anti-slop');
    for (const dir of [mine, slopDir]) {
      if (fs.existsSync(dir) && !fs.existsSync(path.join(dir, '.mine')) && !force) {
        fail(`${dir} already exists and was not made by mine. Add --force to replace its files.`);
      }
    }
    const head = `---\nname: mine\ndescription: The user's own background, thoughts, rules, voice and past work. Use when a task depends on who they are, how they write, what they think or what they have built.\n---\n\n`;
    const how = `\n## Adding to this\n\nWhen the user asks to save a thought or log work, run:\n\n\`\`\`\nMINE_HOME=${JSON.stringify(VAULT)} node ${JSON.stringify(path.join(ROOT, 'mine.mjs'))} think "their words, unedited"\n\`\`\`\n\nUse \`work\` in place of \`think\` for finished work, then \`connect claude\` to refresh this file.\n`;
    fs.mkdirSync(mine, { recursive: true });
    fs.writeFileSync(path.join(mine, 'SKILL.md'), head + context + how);
    fs.cpSync(ANTI_SLOP, slopDir, { recursive: true });
    for (const dir of [mine, slopDir]) fs.writeFileSync(path.join(dir, '.mine'), '');
    return console.log(`Installed skills: ${mine} and ${slopDir}`);
  }

  const file = path.resolve(target);
  if (!fs.existsSync(path.dirname(file))) fail(`No such folder: ${path.dirname(file)}`);
  let inRepo = false;
  try {
    git(path.dirname(file), 'rev-parse', '--show-toplevel');
    inRepo = true;
  } catch {
    // outside git, nothing can be pushed by accident
  }
  if (inRepo && !force)
    fail(
      `${file} is inside a git repo, so your thoughts could get pushed. Add --force if that is fine.`,
    );
  const old = read(file);
  const block = `${START}\n${context}\n${END}`;
  const from = old.indexOf(START);
  const to = old.lastIndexOf(END);
  const next =
    from >= 0 && to > from
      ? old.slice(0, from) + block + old.slice(to + END.length)
      : `${old.trimEnd()}${old.trim() ? '\n\n' : ''}${block}\n`;
  fs.writeFileSync(file, next);
  console.log(`Wrote your context into ${file}`);
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      tag: { type: 'string' },
      pin: { type: 'boolean' },
      author: { type: 'string' },
      force: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, ...rest] = positionals;
  const commands = {
    init,
    think: () => save('thoughts', rest, values),
    work: () => save('work', rest, values),
    scan: () => scan(rest, values),
    find: () => find(rest),
    slop: () => slop(rest),
    compile,
    connect: () => connect(rest, values),
  };
  if (values.help || !command) console.log(HELP);
  else if (!Object.hasOwn(commands, command)) fail(`Unknown command: ${command}\n\n${HELP}`);
  else commands[command]();
} catch (error) {
  if (!(error instanceof UserError) && !error.code?.startsWith('ERR_PARSE_ARGS')) throw error;
  console.error(error.message);
  process.exitCode = 2;
}
