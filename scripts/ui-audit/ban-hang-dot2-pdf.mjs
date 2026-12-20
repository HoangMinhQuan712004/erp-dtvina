// The four 02-VT print templates of a delivery note (two per regime, priced and unpriced) as PDF files.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-dot2-pdf.mjs <outDir> <deliveryNoteId>
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const [out, id] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const list = await api.json('/print/templates?kind=document&key=deliveryNote');
const templates = list.data?.items ?? list.data ?? [];
console.log(JSON.stringify(templates.map((one) => [one.id, one.name, one.regime ?? null])));
for (const one of templates) {
  const response = await fetch(`${api.root}/api/print/documents/deliveryNote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: api.origin, cookie: api.cookie, 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ ids: [id], templateId: one.id, output: 'pdf' }),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  const file = `${out}/${String(one.name).replace(/[^\p{L}\p{N}]+/gu, '-')}.pdf`;
  if (response.status === 200) writeFileSync(file, bytes);
  console.log(response.status, file, bytes.length);
}
