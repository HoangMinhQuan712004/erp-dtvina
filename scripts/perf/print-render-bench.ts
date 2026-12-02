// Times CarboneRenderer.render (fill + PDF) with the warm LibreOffice and without it, on one shipped template.
//   pnpm exec tsx scripts/perf/print-render-bench.ts [template.docx] [runs]
import { readFileSync, writeFileSync } from 'node:fs';

import { CarboneRenderer } from '../../server/print/renderer.js';

const template = process.argv[2] ?? 'server/print/templates/b01-dn.docx';
const runs = Number(process.argv[3] ?? 5);
const format = template.endsWith('.xlsx') ? 'xlsx' : 'docx';
const bytes = readFileSync(template);

for (const warm of [false, true]) {
  const renderer = new CarboneRenderer({ warm });
  const times: number[] = [];
  let last: Uint8Array | undefined;
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    const out = await renderer.render({ template: bytes, format, data: {}, output: 'pdf' } as never);
    times.push(Math.round(performance.now() - started));
    last = out.bytes;
  }
  writeFileSync(`/tmp/perf/render-${warm ? 'warm' : 'cold'}.pdf`, last!);
  console.log(warm ? 'warm' : 'cold', times.join(' '), 'ms');
  renderer.stop();
}
