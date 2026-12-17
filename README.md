# thai-linebreak

Thai is written without spaces between words. PDF generators wrap lines at spaces, so a Thai paragraph either runs out of its box or gets cut in the middle of a word. `thai-linebreak` finds Thai word boundaries with the `Intl.Segmenter` already built into Node.js and browsers, then tells [pdfmake](https://pdfmake.github.io/) or [@react-pdf/renderer](https://react-pdf.org/) where a line may break.

- No dictionary download and no runtime dependencies. The word data is ICU's, shipped with the runtime.
- ESM and CommonJS builds with TypeScript types.
- pdfmake and react-pdf are optional peer dependencies. Install only the one you use.

## Before and after

Rendered by the integration tests, with the same Sarabun font and the same 160 pt wide box on both sides.

**pdfmake 0.3.** Without the helper, pdfmake cuts words in half (โดยไ / ม่, เฉ / พาะ).

![pdfmake without and with thai-linebreak](https://raw.githubusercontent.com/Spidergy07/thai-linebreak/main/docs/pdfmake-before-after.png)

**react-pdf 4.9.** Without the callback, every run of Thai between two spaces is one unbreakable word, so lines run past the box.

![react-pdf without and with thai-linebreak](https://raw.githubusercontent.com/Spidergy07/thai-linebreak/main/docs/react-pdf-before-after.png)

## Install

```sh
npm install thai-linebreak
```

## pdfmake

Pass the document definition through `thaiPdfmake` before `createPdf`. It works the same way on pdfmake 0.3 and 0.2.

```js
import pdfmake from 'pdfmake';
import { thaiPdfmake } from 'thai-linebreak';

pdfmake.setFonts({
  Sarabun: { normal: 'fonts/Sarabun-Regular.ttf', bold: 'fonts/Sarabun-Bold.ttf' },
});

const docDefinition = {
  defaultStyle: { font: 'Sarabun' },
  content: [
    'ภาษาไทยเขียนต่อกันโดยไม่เว้นวรรคระหว่างคำ',
    { table: { body: [['ชื่อสินค้า', 'ราคาต่อหน่วย']] } },
  ],
  footer: (page, pages) => ({ text: `หน้า ${page} จากทั้งหมด ${pages}` }),
};

const pdf = await pdfmake.createPdf(thaiPdfmake(docDefinition)).getBuffer();
```

`thaiPdfmake` walks plain strings, `text` (a string or an array of inlines), `stack`, `columns`, `ul`, `ol`, `section`, `table.body`, `toc.title`, and `header`, `footer` and `background`, including their function forms. It never mutates the input. Other keys are left alone, so `qr` values, image data, links and style names stay as they were. You can also pass a single content node, such as `thaiPdfmake({ text: '...' })`.

On pdfmake 0.2 the call is the same:

```js
const PdfPrinter = require('pdfmake');
const { thaiPdfmake } = require('thai-linebreak');

const printer = new PdfPrinter({ Sarabun: { normal: 'fonts/Sarabun-Regular.ttf' } });
const doc = printer.createPdfKitDocument(thaiPdfmake(docDefinition));
```

### What it changes

Each Thai string becomes an inline array with a 0.01 pt space between words:

```js
thaiPdfmake({ text: 'สวัสดีครับ', bold: true });
// { text: ['สวัสดี', { text: ' ', fontSize: 0.01, characterSpacing: 0 }, 'ครับ'], bold: true }
```

pdfmake's line breaker (the `linebreak` package, which implements Unicode line breaking, UAX #14) may break after a space. At 0.01 pt the space cannot be seen, every font has a space glyph, and pdfmake trims it at the end of a line. `pdftotext` and pdf.js extract the words without these spaces.

A zero width space (U+200B) inside the string is the usual trick, and the line breaker accepts it too. The tests show two problems with it:

- pdfmake 0.2 draws U+200B with the font's missing-glyph box when the font has no glyph for it. Sarabun, Kanit, Prompt, Mitr and most other Thai fonts have none.
- On pdfmake 0.3, a table cell with an `auto` width whose text fits exactly gets its last letter pushed to a new line. pdfmake compares the line width two different ways, and with no trailing space to trim they disagree by a rounding error.

If you still want U+200B in your strings, for HTML for example, use `insertBreaks`.

## react-pdf

Register the hyphenation callback once.

```js
import { Font } from '@react-pdf/renderer';
import { thaiHyphenationCallback } from 'thai-linebreak';

Font.register({ family: 'Sarabun', src: 'fonts/Sarabun-Regular.ttf' });
Font.registerHyphenationCallback(thaiHyphenationCallback);
```

You can also set it on a single `<Text hyphenationCallback={thaiHyphenationCallback}>`.

react-pdf splits text at spaces and asks the callback how each word may break. An unspaced Thai sentence arrives as one long word. The callback returns the Thai words with an empty string between them, which react-pdf lays out as zero-width glue: a break with no hyphen added. Words with no Thai in them are returned whole. To keep react-pdf's built-in English hyphenation for those, use:

```js
import { createThaiHyphenationCallback } from 'thai-linebreak';

Font.registerHyphenationCallback(createThaiHyphenationCallback({ latin: 'hyphenate' }));
```

Requires @react-pdf/renderer 4.7 or later. Earlier releases bundle an older text engine that garbles SARA AM (ำ) and drops text on its own, with or without this package.

## Plain text

```js
import { segmentThai, insertBreaks } from 'thai-linebreak';

segmentThai('สวัสดีครับ น้ำที่นี่ใสมาก');
// ['สวัสดี', 'ครับ', ' ', 'น้ำ', 'ที่', 'นี่', 'ใส', 'มาก']

segmentThai('ใช้Node.jsกับpdfmake', { wordsOnly: true });
// ['ใช้', 'Node.js', 'กับ', 'pdfmake']

insertBreaks('สวัสดีครับ (ทดสอบ) Hello world', { separator: '|' });
// 'สวัสดี|ครับ (ทดสอบ) Hello world'
```

`insertBreaks` is useful for HTML and other renderers too, since browsers also wrap at U+200B.

## API

### `segmentThai(text, options?) => string[]`

Splits `text` with `Intl.Segmenter('th', { granularity: 'word' })`. Spaces, punctuation and emoji come back as their own segments, so `segmentThai(text).join('') === text`. ICU keeps Thai that is glued to Latin letters or digits in one segment (`ใช้Node.js`, `ปี2569`). `segmentThai` splits those at the change of script.

- `wordsOnly` (default `false`): return only segments that contain letters or digits.
- `segmenter`: any object with an `Intl.Segmenter`-style `segment()` method, used instead of the built-in one.

### `insertBreaks(text, options?) => string`

Inserts `separator` (default `'\u200B'`) between two Thai words, or between Thai and a Latin word or number written without a space. It never inserts next to existing whitespace, punctuation or emoji, inside a Latin word or number, before a combining vowel or tone mark, or before ๆ and ฯ. Running it twice gives the same result as running it once. Takes `separator` and `segmenter`.

### `thaiPdfmake(docDefinition, options?)`

Returns a copy of a pdfmake document definition or content node in which every Thai text node can break between words, as described above. Takes `segmenter`.

### `thaiHyphenationCallback` and `createThaiHyphenationCallback(options?)`

A callback for react-pdf's `Font.registerHyphenationCallback`. The factory takes `segmenter` and `latin` (`'keep'`, the default, or `'hyphenate'`).

### `ZWSP`

The string `'\u200B'`.

## Runtime support

`Intl.Segmenter` ships with Node.js 16 and later, Chrome 87, Safari 14.1 and Firefox 125. CI runs the tests on Node.js 20, 22, 24 and 26.

When `Intl.Segmenter` is missing, every function throws a `TypeError` that names the problem. A Node.js build with `small-icu` has the API but no Thai word data. That case throws too, instead of silently returning text with no break opportunities. On either kind of runtime you can pass a polyfill or your own segmenter through the `segmenter` option.

## Limitations

- Word boundaries are only as good as ICU's Thai dictionary. Uncommon loanwords and names can be split in odd places. แพ็กเกจนี้ใช้, for example, comes out as แพ็ก, เก, จนี้ and ใช้. Runtimes with different ICU versions can disagree on a few words.
- `thaiPdfmake` only rewrites the content keys listed above. A `watermark`, document `info` and `qr` values are left as they are.
- `thaiPdfmake` splits every Thai string into several inlines, which makes the PDF a little larger. An inline object such as `{ text: 'ไทย', link }` is replaced by sibling inlines that each keep its properties, because pdfmake drops the properties of an inline that holds a nested array.
- In react-pdf, when one word is split across differently styled runs (a nested `<Text>`), react-pdf may break at the run boundary and add a hyphen. It does the same for Latin text.
- The integration tests use left-aligned text. With `alignment: 'justify'`, pdfmake spreads the extra space over the word boundaries. That was checked by eye, not by a test.

## How it is tested

Unit tests cover segmentation and break insertion on mixed Thai, English, numbers, emoji and punctuation, and check that vowels and tone marks never leave their consonant (น้ำ, ที่, สวัสดีครับ).

The integration tests render real PDFs with pdfmake 0.3, pdfmake 0.2 and react-pdf, using Sarabun at 12 pt in a 160 pt box. pdfjs-dist reads each line back by its y position, and the tests check three things:

1. The laid-out text matches the source, with nothing lost and no hyphens added.
2. Every line break falls on a word boundary reported by `Intl.Segmenter`.
3. No line is wider than its box.

The same checks run on the output without the helper and must fail. That shows each test can see the problem it guards against.

```sh
npm test         # builds, then runs every test
npm run images   # renders docs/*.png from the PDFs the tests wrote (needs pdftoppm)
```

## ภาษาไทย

ภาษาไทยเขียนติดกันโดยไม่เว้นวรรค pdfmake และ react-pdf จึงตัดบรรทัดกลางคำหรือปล่อยให้ข้อความล้นกรอบ แพ็กเกจนี้ใช้ `Intl.Segmenter` ที่มีอยู่แล้วใน Node.js และเบราว์เซอร์หาขอบเขตคำ ไม่ต้องโหลดพจนานุกรมและไม่มี dependency

- pdfmake 0.2 และ 0.3: `pdfmake.createPdf(thaiPdfmake(docDefinition))` แพ็กเกจจะแทรกช่องว่างขนาด 0.01 pt ระหว่างคำ มองไม่เห็นและไม่ต้องใช้อักขระ U+200B ที่ฟอนต์ไทยส่วนใหญ่ไม่มี
- react-pdf 4.7 ขึ้นไป: `Font.registerHyphenationCallback(thaiHyphenationCallback)`

การตัดคำอิงพจนานุกรมของ ICU คำทับศัพท์หรือชื่อเฉพาะบางคำอาจถูกตัดผิดที่

## License

MIT. The Sarabun font in `test/fixtures` is used only by the tests, is not part of the npm package, and is licensed under the SIL Open Font License 1.1 (`test/fixtures/OFL.txt`).
