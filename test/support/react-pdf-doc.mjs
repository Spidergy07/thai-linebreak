import { createElement as h } from 'react';
import { Document, Page, Text, View, Font, renderToBuffer } from '@react-pdf/renderer';
import { FONT_PATH, PARAGRAPH, PAGE, FONT_SIZE, LABEL_SIZE, TOP, BOXES } from './layout.mjs';

Font.register({ family: 'Sarabun', src: FONT_PATH });

const frame = (box) =>
  h(View, {
    style: { position: 'absolute', left: box.left, top: TOP + 14, width: box.width, height: PAGE.height - TOP - 30, borderWidth: 1, borderColor: '#d0503a', borderStyle: 'dashed' },
  });

const column = (box, textProps) =>
  h(View, { style: { position: 'absolute', left: box.left, top: TOP, width: box.width } }, [
    h(Text, { key: 'label', style: { fontSize: LABEL_SIZE, color: '#666666', marginBottom: 8 } }, box.label),
    h(Text, { key: 'body', style: { fontSize: FONT_SIZE, lineHeight: 1.6 }, ...textProps }, PARAGRAPH),
  ]);

/** Side-by-side comparison. `afterProps` are extra props for the right-hand paragraph. */
export const comparisonDoc = (afterProps) =>
  h(Document, null,
    h(Page, { size: [PAGE.width, PAGE.height], style: { fontFamily: 'Sarabun' } }, [
      h(View, { key: 'f1', fixed: true }, frame(BOXES.before)),
      h(View, { key: 'f2', fixed: true }, frame(BOXES.after)),
      h(View, { key: 'c1' }, column(BOXES.before, {})),
      h(View, { key: 'c2' }, column(BOXES.after, afterProps)),
    ]));

/** One paragraph in the left box, laid out with whatever callback is registered on Font. */
export const singleDoc = () =>
  h(Document, null,
    h(Page, { size: [PAGE.width, PAGE.height], style: { fontFamily: 'Sarabun' } }, column(BOXES.before, {})));

export { Font, renderToBuffer };
