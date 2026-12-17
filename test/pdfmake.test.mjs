import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LineBreaker } from 'linebreak';
import { thaiPdfmake, insertBreaks, ZWSP } from 'thai-linebreak';
import { PARAGRAPH, BOXES, FONT_SIZE, extractLines, checkLines, isClean } from './support/layout.mjs';
import { comparisonDoc, render, render02 } from './support/pdfmake-doc.mjs';
import { savePdf } from './support/output.mjs';

const deepFreeze = (o) => {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
};

const THAI = 'สวัสดีครับ';
const SEP = { text: ' ', fontSize: 0.01, characterSpacing: 0 };
const INLINES = ['สวัสดี', SEP, 'ครับ'];
const NODE = { text: INLINES };
const clean = { textChanged: false, midWordBreaks: [], overflows: [] };

test('thaiPdfmake reaches every kind of text node without mutating the input', () => {
  const imageData = 'data:image/png;base64,AAAA';
  const doc = deepFreeze({
    info: { title: THAI },
    content: [
      THAI,
      { text: THAI, style: 'หัวเรื่อง' },
      { text: ['hello ', { text: THAI, bold: true, link: 'https://example.com' }, THAI] },
      { section: [THAI] },
      { stack: [THAI, { text: THAI }] },
      { columns: [THAI, { stack: [THAI] }] },
      { ul: [THAI, { ol: [THAI] }] },
      { table: { widths: ['*', 'auto'], body: [[THAI, { text: THAI }], [{ stack: [THAI] }, '']] } },
      { toc: { title: { text: THAI } } },
      { image: imageData, width: 10 },
      { qr: THAI },
      'plain English',
      'คำ',
      42,
    ],
    header: (page) => ({ text: `${THAI} ${page}` }),
    footer: { text: THAI },
    background: [THAI],
  });
  const before = JSON.stringify(doc);
  const out = thaiPdfmake(doc);

  assert.equal(JSON.stringify(doc), before);
  assert.deepEqual(out.info, { title: THAI });
  assert.deepEqual(out.content, [
    NODE,
    { text: INLINES, style: 'หัวเรื่อง' },
    {
      text: [
        'hello ',
        ...INLINES.map((part) => ({ ...(typeof part === 'string' ? { text: part } : part), bold: true, link: 'https://example.com' })),
        ...INLINES,
      ],
    },
    { section: [NODE] },
    { stack: [NODE, NODE] },
    { columns: [NODE, { stack: [NODE] }] },
    { ul: [NODE, { ol: [NODE] }] },
    { table: { widths: ['*', 'auto'], body: [[NODE, NODE], [{ stack: [NODE] }, '']] } },
    { toc: { title: NODE } },
    { image: imageData, width: 10 },
    { qr: THAI },
    'plain English',
    'คำ',
    42,
  ]);
  assert.deepEqual(out.header(3), { text: ['สวัสดี', SEP, 'ครับ 3'] });
  assert.deepEqual(out.footer, NODE);
  assert.deepEqual(out.background, [NODE]);
});

test('thaiPdfmake accepts a content node or a string as well as a whole document', () => {
  assert.deepEqual(thaiPdfmake({ text: THAI, width: 100 }), { text: INLINES, width: 100 });
  assert.deepEqual(thaiPdfmake(THAI), NODE);
});

const breakPositions = (text) => {
  const breaker = new LineBreaker(text);
  const positions = [];
  for (let bk; (bk = breaker.nextBreak()); ) positions.push(bk.position);
  return positions;
};

test("pdfmake's UAX #14 line breaker (linebreak) breaks after U+200B and spaces, never inside plain Thai", () => {
  assert.deepEqual(breakPositions('สวัสดีครับ'), ['สวัสดีครับ'.length]);
  const zwsp = insertBreaks('สวัสดีครับ');
  assert.deepEqual(breakPositions(zwsp), [zwsp.indexOf(ZWSP) + 1, zwsp.length]);
  assert.deepEqual(breakPositions('สวัสดี ครับ'), [7, 11]);
});

const columns = async (bytes) => ({
  before: checkLines(await extractLines(bytes, BOXES.before), PARAGRAPH, BOXES.before),
  after: checkLines(await extractLines(bytes, BOXES.after), PARAGRAPH, BOXES.after),
});

test('pdfmake 0.3: without the helper Thai breaks mid-word, with it every line ends on a word boundary', async () => {
  const bytes = await render(comparisonDoc((column) => thaiPdfmake(column)));
  savePdf('pdfmake.pdf', bytes);
  const { before, after } = await columns(bytes);

  assert.ok(!isClean(before), 'plain pdfmake output was expected to break Thai badly');
  assert.ok(before.midWordBreaks.length > 0, 'plain pdfmake breaks inside words');
  assert.deepEqual(after, clean);
});

test('pdfmake 0.3: thaiPdfmake on the whole document fixes every column', async () => {
  const { before, after } = await columns(await render(thaiPdfmake(comparisonDoc((column) => column))));
  assert.deepEqual(before, clean);
  assert.deepEqual(after, clean);
});

const HEADINGS = ['ราคาต่อหน่วย', 'ชื่อสินค้า', 'จำนวนเงินรวม', 'ที่อยู่จัดส่ง', 'วันที่สั่งซื้อ', 'รหัสสินค้า', 'จำนวนที่ส่ง', 'หน่วยนับ'];
const PAGE_BOX = { left: 0, width: 1200 };
const tableDoc = (cells) => ({
  pageSize: 'A3',
  pageOrientation: 'landscape',
  defaultStyle: { font: 'Sarabun', fontSize: FONT_SIZE },
  content: [{ table: { body: [[...cells]] } }],
});

test('pdfmake 0.3: auto-width table cells that fit their text stay on one line', async () => {
  const plain = await extractLines(await render(tableDoc(HEADINGS)), PAGE_BOX);
  assert.equal(plain.length, 1, 'without breaks every heading fits on one line');

  const withZwsp = await extractLines(await render(tableDoc(HEADINGS.map((h) => insertBreaks(h)))), PAGE_BOX);
  assert.ok(withZwsp.length > 1, 'U+200B in the string makes pdfmake 0.3 wrap the last letter of an exactly fitting cell');

  const lines = await extractLines(await render(thaiPdfmake(tableDoc(HEADINGS))), PAGE_BOX);
  assert.equal(lines.length, 1);
});

test('pdfmake 0.2: the helper keeps every line on a word boundary and draws no missing glyphs', async () => {
  const withZwsp = await render02(comparisonDoc((column) => ({ ...column, text: insertBreaks(column.text) })));
  const drawn = (await extractLines(withZwsp, BOXES.after)).map((l) => l.text).join('');
  assert.ok(drawn.includes('\u0000'), 'pdfmake 0.2 draws U+200B with the missing glyph of a font that lacks it');

  const bytes = await render02(comparisonDoc((column) => thaiPdfmake(column)));
  savePdf('pdfmake-0.2.pdf', bytes);
  const { before, after } = await columns(bytes);
  assert.ok(before.midWordBreaks.length > 0, 'plain pdfmake 0.2 breaks inside words');
  assert.deepEqual(after, clean);
  const text = (await extractLines(bytes, BOXES.after)).map((l) => l.text).join('');
  assert.ok(!text.includes('\u0000'));
});

test('pdfmake 0.3: colour and links on a Thai inline survive the transform', async () => {
  const doc = () => ({
    compress: false,
    defaultStyle: { font: 'Sarabun' },
    content: [{ text: ['ดูที่ ', { text: 'เว็บไซต์ของเรา', color: '#ff0000', link: 'https://example.com' }] }],
  });
  const count = (bytes) => ({
    links: (bytes.toString('latin1').match(/\/URI/g) ?? []).length,
    red: (bytes.toString('latin1').match(/^1 0 0 scn$/gm) ?? []).length,
  });
  const plain = count(await render(doc()));
  assert.ok(plain.links > 0 && plain.red > 0, 'the plain document has a red link');
  const broken = count(await render(thaiPdfmake(doc())));
  assert.ok(broken.links >= plain.links, 'links kept');
  assert.ok(broken.red >= plain.red, 'colour kept');
});
