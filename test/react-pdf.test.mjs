import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thaiHyphenationCallback, createThaiHyphenationCallback } from 'thai-linebreak';
import { PARAGRAPH, BOXES, extractLines, checkLines, isClean } from './support/layout.mjs';
import { comparisonDoc, singleDoc, Font, renderToBuffer } from './support/react-pdf-doc.mjs';
import { savePdf } from './support/output.mjs';

const englishHyphenation = (word) => (word === 'hyphenation' ? ['hy', 'phen', 'ation'] : [word]);

test('callback returns Thai words separated by empty parts and keeps the word intact', () => {
  assert.deepEqual(thaiHyphenationCallback('สวัสดีครับ'), ['สวัสดี', '', 'ครับ']);
  assert.deepEqual(thaiHyphenationCallback('ใช้Node.jsกับ'), ['ใช้', '', 'Node.js', '', 'กับ']);
  for (const word of ['น้ำที่ไหลผ่านสวน', 'เด็กๆเล่น', 'ราคา1,250บาท']) {
    assert.equal(thaiHyphenationCallback(word).join(''), word);
  }
});

test('callback understands the decomposed SARA AM that react-pdf passes in', () => {
  const word = 'ระหว่างคำเท่านั้น'.replaceAll('ำ', 'ํา');
  const parts = thaiHyphenationCallback(word);
  assert.equal(parts.join(''), word);
  assert.deepEqual(parts.filter(Boolean), ['ระหว่าง', 'คํา', 'เท่านั้น']);
});

test('callback keeps Latin words whole unless asked to hyphenate them', () => {
  assert.deepEqual(thaiHyphenationCallback('hyphenation', englishHyphenation), ['hyphenation']);
  assert.deepEqual(thaiHyphenationCallback('Intl.Segmenter', englishHyphenation), ['Intl.Segmenter']);
  const hyphenating = createThaiHyphenationCallback({ latin: 'hyphenate' });
  assert.deepEqual(hyphenating('hyphenation', englishHyphenation), ['hy', 'phen', 'ation']);
  assert.deepEqual(hyphenating('hyphenation'), ['hyphenation']);
  assert.deepEqual(thaiHyphenationCallback(' '), [' ']);
});

const check = async (bytes, box) => checkLines(await extractLines(bytes, box), PARAGRAPH, box);

test('react-pdf: without the callback Thai overflows the box, with it every line fits and ends on a word boundary', async () => {
  const bytes = await renderToBuffer(comparisonDoc({ hyphenationCallback: thaiHyphenationCallback }));
  savePdf('react-pdf.pdf', bytes);
  const before = await check(bytes, BOXES.before);
  const after = await check(bytes, BOXES.after);

  assert.ok(!isClean(before), 'plain react-pdf output was expected to break Thai badly');
  assert.ok(before.overflows.length > 0, 'plain react-pdf lets Thai run past the box');
  assert.deepEqual(after, { textChanged: false, midWordBreaks: [], overflows: [] });
});

test('react-pdf: Font.registerHyphenationCallback applies the callback to every Text', async () => {
  Font.registerHyphenationCallback(thaiHyphenationCallback);
  try {
    const bytes = await renderToBuffer(singleDoc());
    assert.deepEqual(await check(bytes, BOXES.before), { textChanged: false, midWordBreaks: [], overflows: [] });
  } finally {
    Font.registerHyphenationCallback(null);
  }
});
