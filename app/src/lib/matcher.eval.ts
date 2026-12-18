/// <reference types="node" />
// Evalúa el matcher con salidas de OCR guardadas: npx tsx src/lib/matcher.eval.ts <ocr.json>
import { readFileSync } from 'node:fs';
import { Matcher, type CompactCatalog } from './matcher';

const catalog = JSON.parse(readFileSync(new URL('../../assets/catalog.json', import.meta.url), 'utf8')) as CompactCatalog;
const samples = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { id: number; name: string; lines: string[] }[];
const t0 = Date.now();
const matcher = new Matcher(catalog);
console.log(`índice: ${Date.now() - t0} ms`);

let exact = 0, top3 = 0, nameOk = 0;
const t1 = Date.now();
for (const s of samples) {
  const res = matcher.match(s.lines, 5);
  const ids = res.map((r) => r.printing.id);
  if (ids[0] === s.id) exact++;
  if (ids.slice(0, 3).includes(s.id)) top3++;
  if (res[0]?.printing.name.toLowerCase() === s.name.toLowerCase()) nameOk++;
  else console.log(`✗ ${s.name} → ${res.slice(0, 3).map((r) => `${r.printing.name} (${r.printing.editionTitle})`).join(' | ')}`);
}
const n = samples.length;
console.log(`n=${n} exacta=${exact} top3=${top3} nombre=${nameOk} | ${((Date.now() - t1) / n).toFixed(1)} ms/carta`);
