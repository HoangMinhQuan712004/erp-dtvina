// Time of the first PDF print and of the next ones against a running server (print.md; perf-server.md, "Lần in đầu").
// Start the server, wait a few seconds (the warm LibreOffice starts with a production build), then run this once: the first
// call shows whether LibreOffice was already running.
//   APP_URL=http://127.0.0.1:13220/main E2E_EMAIL=... E2E_PASSWORD=... node scripts/perf/measure-first-print.mjs [N]
// Prints one line per print (ms, HTTP status, bytes). Prints an existing invoice's PDF; creates nothing.
const base = (process.env.APP_URL ?? 'http://127.0.0.1:13100/main').replace(/\/$/u, '');
const N = Number(process.argv[2] ?? 4);
const origin = new URL(base).origin;
const signIn = await fetch(`${base}/api/auth/sign-in/username`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin },
  body: JSON.stringify({ username: process.env.E2E_EMAIL, password: process.env.E2E_PASSWORD }),
});
if (signIn.status !== 200) throw new Error(`sign-in ${signIn.status}`);
const cookie = signIn.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const headers = { cookie, origin, 'content-type': 'application/json' };
const list = await (await fetch(`${base}/api/documents/salesInvoice/records?limit=1`, { headers })).json();
const id = list.data.items[0]?.id;
if (!id) throw new Error('no sales invoice to print');
for (let i = 0; i < N; i += 1) {
  const started = performance.now();
  const response = await fetch(`${base}/api/print/documents/salesInvoice`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` },
    body: JSON.stringify({ ids: [id], labels: {}, output: 'pdf', letterhead: true }),
  });
  const bytes = (await response.arrayBuffer()).byteLength;
  console.log(`print ${i + 1}: ${Math.round(performance.now() - started)} ms, HTTP ${response.status}, ${bytes} bytes`);
}
