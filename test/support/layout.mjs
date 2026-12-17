import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export const FONT_PATH = fileURLToPath(new URL('../fixtures/Sarabun-Regular.ttf', import.meta.url));
export const FONT_BYTES = readFileSync(FONT_PATH);

export const PARAGRAPH =
  'ภาษาไทยเขียนต่อกันเป็นพืดโดยไม่เว้นวรรคระหว่างคำ โปรแกรมสร้าง PDF จึงไม่รู้ว่าควรตัดบรรทัดตรงไหน ' +
  'บางทีข้อความล้นออกนอกกรอบ บางทีก็ตัดกลางคำจนอ่านลำบาก แพ็กเกจนี้ใช้ Intl.Segmenter ที่มีมากับ Node.js ' +
  'หาขอบเขตของคำ แล้วบอกให้โปรแกรมตัดบรรทัดเฉพาะระหว่างคำเท่านั้น ' +
  'น้ำที่ไหลผ่านสวนในหมู่บ้านเล็กๆ ช่วยให้ต้นไม้ทั้ง 1,250 ต้นเติบโตอย่างสวยงาม';

export const PAGE = { width: 500, height: 340 };
export const FONT_SIZE = 12;
export const LABEL_SIZE = 9;
export const TOP = 30;
export const BOXES = {
  before: { left: 30, width: 160, label: 'Without thai-linebreak' },
  after: { left: 310, width: 160, label: 'With thai-linebreak' },
};

// Compare base characters only: PDF text extraction reorders and splits Thai marks, and
// pdfmake 0.2 extracts SARA AM as "ำา" and an undrawn ZWSP as U+0000.
const stripForCompare = (s) =>
  s.replaceAll('\u0E33\u0E32', '\u0E33').normalize('NFKC').replace(/[\s\u0000\u200B\u00AD\p{M}]/gu, '');

/**
 * Text lines that start inside `box` on one page, grouped by baseline. Only runs set at
 * `fontSize` count, which leaves out the labels.
 */
export async function extractLines(pdfBytes, box, { fontSize = FONT_SIZE, page = 1 } = {}) {
  const doc = await getDocument({ data: new Uint8Array(pdfBytes), verbosity: 0, disableFontFace: true }).promise;
  const content = await (await doc.getPage(page)).getTextContent();
  const items = content.items
    .filter((it) => it.str !== '' && Math.round(Math.hypot(it.transform[0], it.transform[1])) === fontSize)
    .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], right: it.transform[4] + it.width }))
    .filter((it) => it.x >= box.left - 1 && it.x < box.left + box.width);
  await doc.destroy();

  const lines = [];
  for (const item of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((l) => Math.abs(l.y - item.y) < 1);
    if (line) line.items.push(item);
    else lines.push({ y: item.y, items: [item] });
  }
  return lines.map((l) => {
    l.items.sort((a, b) => a.x - b.x);
    return {
      y: l.y,
      left: l.items[0].x,
      right: Math.max(...l.items.map((i) => i.right)),
      text: l.items.map((i) => i.str).join(''),
    };
  });
}

/** Positions (in stripped characters) where Intl.Segmenter puts a word boundary. */
function wordBoundaries(text) {
  const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
  const offsets = new Set();
  for (const { index } of segmenter.segment(text)) offsets.add(stripForCompare(text.slice(0, index)).length);
  offsets.add(stripForCompare(text).length);
  return offsets;
}

/**
 * Check laid-out lines against the source paragraph. Returns the problems found:
 * text that changed (lost, reordered, or hyphens added), line breaks that are not
 * Intl.Segmenter word boundaries, and lines wider than the box.
 */
export function checkLines(lines, paragraph, box) {
  const problems = { textChanged: false, midWordBreaks: [], overflows: [] };
  const expected = stripForCompare(paragraph);
  const boundaries = wordBoundaries(paragraph);
  let offset = 0;
  for (const [i, line] of lines.entries()) {
    offset += stripForCompare(line.text).length;
    if (i < lines.length - 1 && !boundaries.has(offset)) {
      problems.midWordBreaks.push(`${line.text.trim()} | ${lines[i + 1].text.trim()}`);
    }
    if (line.right > box.left + box.width + 0.5) {
      problems.overflows.push(`${line.text.trim()} (right edge ${line.right.toFixed(1)} > ${box.left + box.width})`);
    }
  }
  problems.textChanged = lines.map((l) => stripForCompare(l.text)).join('') !== expected;
  return problems;
}

export const isClean = (p) => !p.textChanged && p.midWordBreaks.length === 0 && p.overflows.length === 0;
