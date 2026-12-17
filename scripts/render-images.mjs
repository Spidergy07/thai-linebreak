import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

mkdirSync('docs', { recursive: true });
for (const name of ['pdfmake', 'react-pdf']) {
  const pdf = `test/output/${name}.pdf`;
  if (!existsSync(pdf)) throw new Error(`${pdf} is missing. Run npm test first.`);
  execFileSync('pdftoppm', ['-png', '-r', '150', '-singlefile', pdf, `docs/${name}-before-after`], { stdio: 'inherit' });
  console.log(`docs/${name}-before-after.png`);
}
