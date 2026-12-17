import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentThai, insertBreaks, ZWSP } from 'thai-linebreak';

const MARK = /^\p{M}/u;
const SAMPLES = [
  'สวัสดีครับ',
  'น้ำที่ไหลผ่านสวนในหมู่บ้านเล็กๆ',
  'ภาษาไทยเขียนต่อกันเป็นพืดโดยไม่เว้นวรรคระหว่างคำ',
  'ใช้Node.jsกับpdfmake😀ดีมาก',
  'ราคา 1,250 บาท (ประมาณ) ปี2569 พ.ศ. ๒๕๖๙',
  'ครับ😀👨‍👩‍👧ค่ะ กรุงเทพฯ ฯลฯ',
  'Hello, world! internationalization',
  '  ช่องว่าง\tแท็บ\nบรรทัดใหม่  ',
  'ปู่ย่าตายายไปทำบุญที่วัด',
];

test('segmentThai splits Thai into dictionary words', () => {
  assert.deepEqual(segmentThai('สวัสดีครับ'), ['สวัสดี', 'ครับ']);
  assert.deepEqual(segmentThai('น้ำที่'), ['น้ำ', 'ที่']);
});

test('segmentThai is lossless and never starts a segment with a combining mark', () => {
  for (const text of SAMPLES) {
    const segments = segmentThai(text);
    assert.equal(segments.join(''), text);
    for (const s of segments) assert.ok(!MARK.test(s), `segment ${JSON.stringify(s)} of ${JSON.stringify(text)} starts with a mark`);
  }
});

test('segmentThai keeps vowels and tone marks with their base consonant', () => {
  for (const word of ['น้ำ', 'ที่', 'ปู่', 'เล็กๆ', 'สวัสดี']) assert.deepEqual(segmentThai(word), [word]);
  assert.deepEqual(segmentThai('ดื่มน้ำที่บ้านปู่'), ['ดื่ม', 'น้ำ', 'ที่', 'บ้าน', 'ปู่']);
});

test('segmentThai splits Thai glued to Latin letters or digits at the script change', () => {
  assert.deepEqual(segmentThai('ใช้Node.jsกับpdfmake'), ['ใช้', 'Node.js', 'กับ', 'pdfmake']);
  assert.deepEqual(segmentThai('ปี2569'), ['ปี', '2569']);
});

test('segmentThai keeps numbers, emoji and Latin words whole', () => {
  const segments = segmentThai('ราคา 1,250 บาท ครับ😀👨‍👩‍👧ค่ะ internationalization');
  assert.ok(segments.includes('1,250'));
  assert.ok(segments.includes('😀'));
  assert.ok(segments.includes('👨‍👩‍👧'));
  assert.ok(segments.includes('internationalization'));
});

test('segmentThai wordsOnly drops spaces, punctuation and emoji', () => {
  assert.deepEqual(segmentThai('สวัสดี ครับ (ค่ะ) 😀 ❤️ 1️⃣', { wordsOnly: true }), ['สวัสดี', 'ครับ', 'ค่ะ']);
});

test('segmentThai returns [] for empty input and rejects non-strings', () => {
  assert.deepEqual(segmentThai(''), []);
  assert.throws(() => segmentThai(42), TypeError);
});

test('insertBreaks puts a zero width space between Thai words', () => {
  assert.equal(insertBreaks('สวัสดีครับ'), `สวัสดี${ZWSP}ครับ`);
  assert.equal(insertBreaks('น้ำที่ไหล'), `น้ำ${ZWSP}ที่${ZWSP}ไหล`);
});

test('insertBreaks leaves Latin-only text untouched', () => {
  for (const text of ['Hello, world!', 'internationalization', 'Node.js 22.0', '']) {
    assert.equal(insertBreaks(text), text);
  }
});

test('insertBreaks only adds separators between two word characters', () => {
  const sep = '|';
  for (const text of SAMPLES) {
    const out = insertBreaks(text, { separator: sep });
    assert.equal(out.replaceAll(sep, ''), text);
    for (const [i, ch] of [...out].entries()) {
      if (ch !== sep) continue;
      const before = [...out][i - 1];
      const after = [...out][i + 1];
      assert.match(before, /[\p{L}\p{M}\p{N}]/u, `separator after ${JSON.stringify(before)} in ${out}`);
      assert.match(after, /[\p{L}\p{N}]/u, `separator before ${JSON.stringify(after)} in ${out}`);
    }
  }
});

test('insertBreaks does not split Latin words, numbers, punctuation or emoji off', () => {
  assert.equal(insertBreaks('ใช้Node.jsกับpdfmake', { separator: '|' }), 'ใช้|Node.js|กับ|pdfmake');
  assert.equal(insertBreaks('ราคา 1,250 บาท', { separator: '|' }), 'ราคา 1,250 บาท');
  assert.equal(insertBreaks('(ประมาณ) "คำพูด"', { separator: '|' }), '(ประมาณ) "คำ|พูด"');
  assert.equal(insertBreaks('ครับ😀ค่ะ', { separator: '|' }), 'ครับ😀ค่ะ');
});

test('insertBreaks never breaks next to emoji, including VS16 and keycap sequences', () => {
  for (const text of ['ครับ😀ค่ะ', 'ครับ❤️ค่ะ', 'ราคา1️⃣บาท', 'ครับ👨‍👩‍👧ค่ะ']) {
    assert.equal(insertBreaks(text, { separator: '|' }), text);
  }
});

test('insertBreaks never breaks before MAIYAMOK or PAIYANNOI', () => {
  assert.equal(insertBreaks('เด็กๆเล่น', { separator: '|' }), 'เด็กๆ|เล่น');
  assert.ok(!insertBreaks('กรุงเทพฯ', { separator: '|' }).includes('|ฯ'));
});

test('insertBreaks is idempotent', () => {
  for (const text of SAMPLES) {
    const once = insertBreaks(text);
    assert.equal(insertBreaks(once), once);
  }
});

test('insertBreaks finds the same words when SARA AM is decomposed', () => {
  const composed = 'แล้วบอกให้โปรแกรมตัดบรรทัดเฉพาะระหว่างคำเท่านั้น';
  const decomposed = composed.replaceAll('ำ', 'ํา');
  assert.equal(insertBreaks(decomposed, { separator: '|' }).replaceAll('ํา', 'ำ'), insertBreaks(composed, { separator: '|' }));
});

test('a custom segmenter replaces Intl.Segmenter', () => {
  const everyChar = { segment: (s) => [...s].map((segment, index) => ({ segment, index })) };
  assert.deepEqual(segmentThai('กขค', { segmenter: everyChar }), ['ก', 'ข', 'ค']);
  assert.equal(insertBreaks('กขค', { segmenter: everyChar, separator: '|' }), 'ก|ข|ค');
});
