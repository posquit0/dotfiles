// Run: node --test lib/html-plan-pack.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const pack = fileURLToPath(new URL('../private_dot_agents/private_plugins/private_html/private_skills/private_plan/runtime/pack.mjs', import.meta.url));
const page = (block, title = 'Test the plan') => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<title data-ko="테스트 계획">Test Plan</title><link rel="stylesheet" href="htmlplan.css"><script src="htmlplan.js" defer></script></head>
<body><h1>${title}</h1><main><doc-plan><doc-claim><p data-ko="테스트합니다.">This works.</p>${block}</doc-claim>
<doc-claim aux="scope"><p>Scope stays fixed.</p></doc-claim></doc-plan></main></body></html>`;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'html-plan-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const options = { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } };
  const path = name => join(dir, name);
  const run = (status, ...args) => {
    const result = spawnSync(process.execPath, [pack, ...args], options);
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout;
  };
  return { path, run, read: name => readFileSync(path(name), 'utf8'), write: (name, value) => writeFileSync(path(name), value),
    git: (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], options) };
}

test('output names keep source files intact, including aliases and artifact collisions', t => {
  const { path, read, write, run } = fixture(t);
  const source = page('<doc-code>test</doc-code>');
  write('plan.src.en.html', source);
  run(0, 'plan.src.en.html');
  assert.ok(read('plan.src.en.html') === source);
  assert.match(read('plan.src.en.packed.html'), /data-htmlplan-packed/);
  write('plan.src.html', source);
  run(0, 'plan.src.html');
  assert.match(read('plan.html'), /data-htmlplan-packed/);
  run(1, 'plan.src.html', '-o', 'plan.src.html');
  linkSync(path('plan.src.html'), path('alias.html'));
  run(1, 'plan.src.html', '--out', 'alias.html');
  assert.equal(read('plan.src.html'), source);
  write('keep.artifact.html', source);
  run(1, 'keep.artifact.html', '--artifact', '-o', 'keep.packed.html');
  assert.equal(read('keep.artifact.html'), source);
  assert.ok(!existsSync(path('keep.packed.html')));
  run(0, 'plan.src.html', '--artifact', '-o', 'bundle');
  assert.match(read('bundle'), /data-htmlplan-packed/);
  assert.doesNotMatch(read('bundle.artifact.html'), /<html\b/);
});

test('Git sources honor the checkout subdirectory and never fall back to worktree files for a ref', t => {
  const { path, write, read, git, run } = fixture(t);
  mkdirSync(path('repo/sub'), { recursive: true });
  git('init', '-q', 'repo');
  write('repo/code.ts', 'outside root');
  write('repo/sub/code.ts', 'inside root');
  git('-C', 'repo', 'add', '.');
  git('-C', 'repo', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  const args = ['plan.html', '--root', 'repo/sub'];
  write('plan.html', page('<doc-code src="code.ts"></doc-code>'));
  run(0, ...args);
  assert.match(read('plan.packed.html'), /sha="[0-9a-f]+"/);
  write('repo/sub/code.ts', 'uncommitted');
  const calls = (ref, file) => `<doc-calls ref="${ref}"><script type="text/plain">~ run() @ ${file}:1</script></doc-calls>`;
  write('plan.html', page('<doc-code src="code.ts" ref="HEAD"></doc-code>' + calls('HEAD', 'code.ts')));
  run(0, ...args);
  assert.equal(read('plan.packed.html').match(/inside root/g)?.length, 2);
  assert.doesNotMatch(read('plan.packed.html'), /outside root|uncommitted/);
  for (const block of ['<doc-code src="code.ts" ref="missing"></doc-code>', calls('missing', 'code.ts')]) {
    write('plan.html', page(block));
    assert.match(run(1, ...args), /ref="missing"/);
  }
  write('repo/sub/new.ts', 'only on disk');
  write('plan.html', page(calls('HEAD', 'new.ts')));
  assert.match(run(0, ...args), /not found/);
  assert.doesNotMatch(read('plan.packed.html'), /only on disk/);
});

test('markup in source stays literal, and both outputs share revision metadata', t => {
  const { write, read, run } = fixture(t);
  const code = '<!doctype html><html><head><title>Component</title><meta charset="utf-8"><link rel="stylesheet" href="ui.css"></head><body><img src="icon.svg"></body></html>';
  write('component.html', code);
  write('ui.css', 'body {}');
  write('icon.svg', '<svg/>');
  const source = page('<doc-code src="component.html"></doc-code><img src="icon.svg">');
  write('plan.html', source.replace('<head>', '<head><!-- <title>Example</title> -->'));
  run(0, 'plan.html', '--artifact');
  const revision = name => read(name).match(/<meta name="html-plan-revision" content="([a-f0-9]{64})">/)?.[1];
  const first = revision('plan.packed.html');
  assert.ok(first);
  assert.match(read('plan.artifact.html').slice(0, 1024), /<meta charset="utf-8">/);
  for (const name of ['plan.packed.html', 'plan.artifact.html']) {
    const html = read(name);
    assert.ok(html.includes(`<script type="text/plain">${code}</script>`));
    assert.match(html, /<img src="data:image\/svg\+xml;base64,/);
    assert.ok(html.includes('<!-- <title>Example</title> -->'));
    assert.ok(html.includes('<title data-ko="테스트 계획">Test Plan</title>'));
    assert.match(html, /data-ko="테스트합니다\."/);
    assert.match(html, /<meta name="generator" content="html:plan">/);
    assert.match(html, /<meta name="html-plan-version" content="1\.3\.0">/);
    assert.equal(revision(name), first);
  }
  write('htmlplan.css', 'body { margin: 0 }');
  run(0, 'plan.html');
  assert.equal(revision('plan.packed.html'), first);
  write('component.html', 'updated');
  run(0, 'plan.html');
  assert.ok(revision('plan.packed.html'));
  assert.notEqual(revision('plan.packed.html'), first);
});

test('pins in file-backed blocks use the filled line range', t => {
  const { write, run } = fixture(t);
  write('code.ts', 'a\nb\nc');
  for (const tag of ['doc-code', 'doc-schema']) {
    const source = line => page(`<${tag} lang="ts" src="code.ts" lines="2-3"><doc-pin line="${line}">Look here.</doc-pin></${tag}>`);
    write('plan.html', source(2));
    run(0, 'plan.html', '--lint-only');
    write('plan.html', source(1));
    assert.match(run(1, 'plan.html', '--lint-only'), /no such line/);
  }
});

test('lint accepts zero through five decisions and three through seven title words', t => {
  const { write, run } = fixture(t);
  for (const [count, words] of [[0, 2], [1, 3], [5, 7], [6, 8]]) {
    const asks = Array.from({ length: count }, (_, i) => `<doc-ask id="ask${i}"><p>Agree?</p><input type="checkbox" name="q${i}"></doc-ask>`).join('');
    write('plan.html', page('<doc-code>test</doc-code>' + asks, 'Word '.repeat(words)));
    const log = run(0, 'plan.html', '--lint-only');
    assert.equal(/doc-plan: \d+ decisions/.test(log), count > 5);
    assert.equal(/3 to 7 words/.test(log), words < 3 || words > 7);
  }
});

test('bilingual plans keep markup out of translations and use a plain diagram dictionary', t => {
  const { write, run } = fixture(t);
  const source = page('<doc-note data-ko="확인하세요.">Check this.</doc-note>')
    .replace('lang="ko"', 'lang="en"').replace('<h1>', '<h1 data-ko="계획 검토">')
    .replace('</head>', '<script id="plan-terms" type="application/json">{"Subnet":"서브넷"}</script></head>');
  write('plan.html', source);
  run(0, 'plan.html', '--lint-only');
  for (const [part, bad, message] of [
    ['확인하세요.', '', /Empty Korean translation/],
    ['Check this.', '<b>Check this.</b>', /text-only children/],
    ['"서브넷"', 'false', /plan-terms/],
    ['"서브넷"', 'invalid', /plan-terms/],
  ]) {
    write('plan.html', source.replace(part, bad));
    assert.match(run(1, 'plan.html', '--lint-only'), message);
  }
});
