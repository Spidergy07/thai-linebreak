export interface WordSegmenter {
  segment(input: string): Iterable<{ segment: string; index: number }>;
}

export interface SegmentOptions {
  /** Replaces `new Intl.Segmenter('th', { granularity: 'word' })`, e.g. with a polyfill. */
  segmenter?: WordSegmenter;
}

export interface SegmentThaiOptions extends SegmentOptions {
  /** Drop whitespace, punctuation and emoji segments. Default `false`, which keeps `join('')` lossless. */
  wordsOnly?: boolean;
}

export interface InsertBreaksOptions extends SegmentOptions {
  /** Inserted at each Thai word boundary. Default U+200B ZERO WIDTH SPACE. */
  separator?: string;
}

export const ZWSP = '\u200B';

const THAI = /[฀-๿]/;
const NON_THAI_VISIBLE = /[^฀-๿\s]/;
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
const MARK = /\p{M}/u;
// MAIYAMOK and PAIYANNOI belong to the word before them.
const NO_BREAK_BEFORE = /^[ๆฯ]/;
// Emoji, including ones whose last code point is VS16 or a keycap mark (both \p{M}).
const EMOJI = /[\p{Extended_Pictographic}\uFE0F\u20E3]/u;

let cachedSegmenter: WordSegmenter | undefined;

function defaultSegmenter(): WordSegmenter {
  if (cachedSegmenter) return cachedSegmenter;
  const Segmenter = typeof Intl === 'object' && Intl !== null ? Intl.Segmenter : undefined;
  if (typeof Segmenter !== 'function') {
    throw new TypeError(
      'thai-linebreak: Intl.Segmenter is not available in this runtime. ' +
        'It ships with Node.js 16+, Chrome 87+, Safari 14.1+ and Firefox 125+. ' +
        'Elsewhere, pass a compatible segmenter through the `segmenter` option.',
    );
  }
  const segmenter = new Segmenter('th', { granularity: 'word' });
  // small-icu builds have the API but no Thai dictionary, so Thai comes back as one segment.
  if (Array.from(segmenter.segment('สวัสดีครับ')).length < 2) {
    throw new Error(
      'thai-linebreak: Intl.Segmenter has no Thai word data in this runtime (small-icu build?). ' +
        'Use a full-icu build or pass a segmenter through the `segmenter` option.',
    );
  }
  cachedSegmenter = segmenter;
  return segmenter;
}

// react-pdf hands its hyphenation callback text where SARA AM is split into NIKHAHIT +
// SARA AA, which ICU's dictionary does not know. Segment the composed form and slice
// the original string at the same places.
function rawSegments(text: string, segmenter: WordSegmenter): string[] {
  if (!text.includes('\u0E4D\u0E32')) return Array.from(segmenter.segment(text), (s) => s.segment);
  let composed = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; i++) {
    origin.push(i);
    if (text[i] === '\u0E4D' && text[i + 1] === '\u0E32') {
      composed += '\u0E33';
      i++;
    } else {
      composed += text[i];
    }
  }
  origin.push(text.length);
  return Array.from(segmenter.segment(composed), ({ segment, index }) =>
    text.slice(origin[index], origin[index + segment.length]),
  );
}

// ICU keeps "ใช้Node.js" or "ปี2569" as one segment. Split where letters or digits
// switch between Thai and another script; marks stay with the character before them.
function splitScriptRuns(segment: string): string[] {
  const runs: string[] = [];
  let current = '';
  let currentIsThai: boolean | undefined;
  for (const ch of segment) {
    const base = WORD_CHAR.test(ch) && !MARK.test(ch);
    const isThai = THAI.test(ch);
    if (base && currentIsThai !== undefined && isThai !== currentIsThai && current !== '') {
      runs.push(current);
      current = '';
    }
    if (base) currentIsThai = isThai;
    current += ch;
  }
  if (current !== '') runs.push(current);
  return runs;
}

function segmentAll(text: string, segmenter: WordSegmenter): string[] {
  const out: string[] = [];
  for (const segment of rawSegments(text, segmenter)) {
    if (!THAI.test(segment) || !NON_THAI_VISIBLE.test(segment)) {
      out.push(segment);
      continue;
    }
    for (const run of splitScriptRuns(segment)) {
      if (THAI.test(run)) out.push(...rawSegments(run, segmenter));
      else out.push(run);
    }
  }
  return out;
}

function lastChar(s: string): string {
  const chars = Array.from(s.slice(-2));
  return chars[chars.length - 1];
}

// A break is allowed only between two letters or digits where at least one side is Thai.
// That rules out breaks next to whitespace, punctuation and emoji, and inside Latin words.
function canBreakBetween(before: string, after: string): boolean {
  const a = lastChar(before);
  const b = String.fromCodePoint(after.codePointAt(0)!);
  if (!WORD_CHAR.test(a) || !WORD_CHAR.test(b) || EMOJI.test(before) || EMOJI.test(after)) return false;
  if (MARK.test(b) || NO_BREAK_BEFORE.test(after)) return false;
  return THAI.test(a) || THAI.test(b);
}

/** Pieces of `text` that must stay on one line; a line may break between any two of them. */
function unbreakableChunks(text: string, segmenter: WordSegmenter): string[] {
  const chunks: string[] = [];
  let current = '';
  let previous = '';
  for (const segment of segmentAll(text, segmenter)) {
    if (current !== '' && canBreakBetween(previous, segment)) {
      chunks.push(current);
      current = '';
    }
    current += segment;
    previous = segment;
  }
  if (current !== '') chunks.push(current);
  return chunks;
}

function assertString(value: unknown, fn: string): asserts value is string {
  if (typeof value !== 'string') throw new TypeError(`thai-linebreak: ${fn} expects a string`);
}

/**
 * Split text into words with `Intl.Segmenter('th', { granularity: 'word' })`.
 * Spaces, punctuation and emoji are kept as their own segments, so the result joins back
 * into `text`. Thai glued to Latin letters or digits is split at the script change.
 */
export function segmentThai(text: string, options: SegmentThaiOptions = {}): string[] {
  assertString(text, 'segmentThai');
  if (text === '') return [];
  const segments = segmentAll(text, options.segmenter ?? defaultSegmenter());
  return options.wordsOnly ? segments.filter((s) => WORD_CHAR.test(s) && !EMOJI.test(s)) : segments;
}

/**
 * Insert `separator` (default U+200B) at every Thai word boundary. Latin words, numbers,
 * whitespace and punctuation are left alone, and a second run changes nothing.
 */
export function insertBreaks(text: string, options: InsertBreaksOptions = {}): string {
  assertString(text, 'insertBreaks');
  if (!THAI.test(text)) return text;
  return unbreakableChunks(text, options.segmenter ?? defaultSegmenter()).join(options.separator ?? ZWSP);
}

type Node = unknown;
type NodeObject = Record<string, unknown>;

const CONTENT_KEYS = ['content', 'stack', 'columns', 'ul', 'ol', 'section'];
const PAGE_KEYS = ['header', 'footer', 'background'];
// pdfmake breaks after a space (UAX #14 class SP). At 0.01 pt the space is invisible, every
// font has the glyph, and pdfmake trims it at line ends. A U+200B in the string would also
// break, but pdfmake 0.2 draws it as a missing-glyph box in most Thai fonts, and pdfmake 0.3
// then wraps the last letter of a cell whose auto width fits its text exactly.
const BREAK_INLINE = { text: ' ', fontSize: 0.01, characterSpacing: 0 };

/** Returns the string itself, or the inline array that replaces it. */
type BreakText = (text: string) => string | Node[];

function isObject(value: unknown): value is NodeObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// pdfmake flattens nested inline arrays and drops the outer inline's properties, so an inline
// that needs breaks is replaced by sibling inlines that each carry its properties.
function breakInlines(inlines: Node[], breakText: BreakText): Node[] {
  return inlines.flatMap((inline): Node[] => {
    if (typeof inline === 'string') return [breakText(inline)].flat();
    if (!isObject(inline)) return [inline];
    if (Array.isArray(inline.text)) return [{ ...inline, text: breakInlines(inline.text, breakText) }];
    if (typeof inline.text !== 'string') return [inline];
    const broken = breakText(inline.text);
    if (typeof broken === 'string') return [inline];
    return broken.map((part) => ({ ...inline, ...(typeof part === 'string' ? { text: part } : (part as NodeObject)) }));
  });
}

function walk(node: Node, breakText: BreakText): Node {
  if (typeof node === 'string') {
    const broken = breakText(node);
    return typeof broken === 'string' ? broken : { text: broken };
  }
  if (Array.isArray(node)) return node.map((child) => walk(child, breakText));
  if (!isObject(node)) return node;

  const copy: NodeObject = { ...node };
  if (typeof node.text === 'string') copy.text = breakText(node.text);
  else if (Array.isArray(node.text)) copy.text = breakInlines(node.text, breakText);
  for (const key of CONTENT_KEYS) {
    if (key in node) copy[key] = walk(node[key], breakText);
  }
  for (const key of PAGE_KEYS) {
    if (key in node) copy[key] = walkPageContent(node[key], breakText);
  }
  if (isObject(node.table) && Array.isArray(node.table.body)) {
    const body = node.table.body.map((row: unknown) => (Array.isArray(row) ? row.map((cell) => walk(cell, breakText)) : row));
    copy.table = { ...node.table, body };
  }
  if (isObject(node.toc) && 'title' in node.toc) {
    copy.toc = { ...node.toc, title: walk(node.toc.title, breakText) };
  }
  return copy;
}

function walkPageContent(value: unknown, breakText: BreakText): unknown {
  if (typeof value !== 'function') return walk(value, breakText);
  return function (this: unknown, ...args: unknown[]) {
    return walk(value.apply(this, args), breakText);
  };
}

/**
 * Copy a pdfmake document definition, or any piece of content, so that lines can break
 * between Thai words. Each Thai string becomes an inline array with an invisible 0.01 pt
 * space at every word boundary. Covers plain strings, `text` (string or inline array),
 * `stack`, `columns`, `ul`, `ol`, `section`, `table.body`, `toc.title`, and `header` / `footer` /
 * `background` (including function forms). The input is not mutated.
 */
export function thaiPdfmake<T>(docDefinition: T, options: SegmentOptions = {}): T {
  const breakText: BreakText = (text) => {
    if (!THAI.test(text)) return text;
    const chunks = unbreakableChunks(text, options.segmenter ?? defaultSegmenter());
    if (chunks.length < 2) return text;
    return chunks.flatMap((chunk, i) => (i === 0 ? [chunk] : [{ ...BREAK_INLINE }, chunk]));
  };
  return walk(docDefinition, breakText) as T;
}

export type HyphenationCallback = (word: string, fallback?: (word: string) => string[]) => string[];

export interface ThaiHyphenationOptions extends SegmentOptions {
  /**
   * Words with no Thai in them. `'keep'` (default) never breaks them. `'hyphenate'` hands
   * them to react-pdf's built-in English hyphenation, which react-pdf 4.x passes to the
   * callback as its second argument.
   */
  latin?: 'keep' | 'hyphenate';
}

/**
 * Build a callback for react-pdf's `Font.registerHyphenationCallback`.
 *
 * react-pdf splits text on spaces, so an unspaced Thai sentence arrives as one word. The
 * callback returns its Thai words with an empty string between them. react-pdf turns an
 * empty part into zero-width glue: a break opportunity that adds no hyphen.
 */
export function createThaiHyphenationCallback(options: ThaiHyphenationOptions = {}): HyphenationCallback {
  const latin = options.latin ?? 'keep';
  return (word, fallback) => {
    if (typeof word !== 'string' || word === '') return [];
    if (!THAI.test(word)) {
      return latin === 'hyphenate' && typeof fallback === 'function' ? fallback(word) : [word];
    }
    const parts: string[] = [];
    for (const chunk of unbreakableChunks(word, options.segmenter ?? defaultSegmenter())) {
      if (parts.length > 0) parts.push('');
      parts.push(chunk);
    }
    return parts;
  };
}

/** `Font.registerHyphenationCallback(thaiHyphenationCallback)` */
export const thaiHyphenationCallback: HyphenationCallback = createThaiHyphenationCallback();
