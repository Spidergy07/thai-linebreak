import pdfmake from 'pdfmake';
import PdfPrinter02 from 'pdfmake-0.2';
import { FONT_PATH, PARAGRAPH, PAGE, FONT_SIZE, LABEL_SIZE, TOP, BOXES } from './layout.mjs';

pdfmake.setFonts({ Sarabun: { normal: FONT_PATH, bold: FONT_PATH, italics: FONT_PATH, bolditalics: FONT_PATH } });
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path) => path === FONT_PATH);

const gap = BOXES.after.left - BOXES.before.left - BOXES.before.width;
const frame = (box) => ({ type: 'rect', x: box.left, y: TOP + 14, w: box.width, h: PAGE.height - TOP - 30, lineColor: '#d0503a', dash: { length: 3 } });

/** Side-by-side comparison: the same paragraph without and with a transformed copy. */
export function comparisonDoc(transformAfter) {
  return {
    pageSize: PAGE,
    pageMargins: [BOXES.before.left, TOP, PAGE.width - BOXES.after.left - BOXES.after.width, 10],
    defaultStyle: { font: 'Sarabun', fontSize: FONT_SIZE, lineHeight: 1.1 },
    background: () => ({ canvas: [frame(BOXES.before), frame(BOXES.after)] }),
    content: [
      {
        columns: [
          { width: BOXES.before.width, text: BOXES.before.label },
          { width: gap, text: '' },
          { width: BOXES.after.width, text: BOXES.after.label },
        ],
        fontSize: LABEL_SIZE,
        color: '#666666',
        margin: [0, 0, 0, 8],
      },
      {
        columns: [
          { width: BOXES.before.width, text: PARAGRAPH },
          { width: gap, text: '' },
          transformAfter({ width: BOXES.after.width, text: PARAGRAPH }),
        ],
      },
    ],
  };
}

export const render = (docDefinition) => pdfmake.createPdf(docDefinition).getBuffer();

const printer02 = new PdfPrinter02({ Sarabun: { normal: FONT_PATH, bold: FONT_PATH, italics: FONT_PATH, bolditalics: FONT_PATH } });

/** Same document through pdfmake 0.2.x, whose API is a printer that streams a PDFKit document. */
export function render02(docDefinition) {
  const doc = printer02.createPdfKitDocument(docDefinition);
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.end();
  return done;
}
