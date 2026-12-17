import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../output/', import.meta.url));

/** Keep rendered PDFs for `npm run images` and for looking at failures. */
export function savePdf(name, bytes) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + name, bytes);
}
