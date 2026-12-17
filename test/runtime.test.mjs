import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const run = (setup, body) =>
  execFileSync(process.execPath, ['--input-type=module', '-e', `${setup}\nconst m = await import('thai-linebreak');\n${body}`], { encoding: 'utf8' });

test('without Intl.Segmenter, a clear TypeError names the missing API and the option', () => {
  const out = run('delete Intl.Segmenter;', "try { m.insertBreaks('สวัสดีครับ'); } catch (e) { console.log(e.name + ': ' + e.message); }");
  assert.match(out, /^TypeError: .*Intl\.Segmenter is not available/);
  assert.match(out, /`segmenter` option/);
});

test('without Intl.Segmenter, the segmenter option still works', () => {
  const out = run(
    'delete Intl.Segmenter;',
    "const segmenter = { segment: (s) => s.match(/สวัสดี|ครับ/g).map((segment, i, a) => ({ segment, index: a.slice(0, i).join('').length })) };\nconsole.log(m.insertBreaks('สวัสดีครับ', { segmenter, separator: '|' }));",
  );
  assert.equal(out.trim(), 'สวัสดี|ครับ');
});

test('a segmenter with no Thai dictionary is rejected instead of silently doing nothing', () => {
  const out = run(
    "Intl.Segmenter = class { segment(s) { return [{ segment: s, index: 0 }]; } };",
    "try { m.insertBreaks('สวัสดีครับ'); } catch (e) { console.log(e.message); }",
  );
  assert.match(out, /no Thai word data/);
});
