// A test harness, not part of the application: lets a Playwright run sign in as many times as its tests need.
//
// The application's sign-in limit (Better Auth, 3 per 10 s per address and path, on in production) counts each person
// by the address Caddy puts in X-Forwarded-For. A test run on this machine is one address, so its tests meet the limit
// within seconds (429 on sign-in, 2026-12-04). This small proxy stands where Caddy stands: it forwards every request to
// the application and gives each SIGN-IN request an address of its own (203.0.113.x, the documentation range), as the
// separate people the tests stand for would have. Everything else (cookies, bodies, files, the WebSocket) passes
// unchanged; the limiter stays on in the application, and what it counts per address is unchanged.
//
//   node scripts/deploy/spread-addresses-proxy.mjs [listen-port=13500] [target-port=13400]
//   APP_URL=http://127.0.0.1:13500/main pnpm exec playwright test ...
import http from 'node:http';
import net from 'node:net';

const listen = Number(process.argv[2] ?? 13500);
const target = Number(process.argv[3] ?? 13400);
let counter = 0;
const address = () => {
  counter += 1;
  return `203.0.113.${(counter % 250) + 1}`;
};
// Every other request keeps one stable address per run, like one person's browser.
const stable = '198.51.100.7';
const PUBLIC_ORIGIN = process.env.PUBLIC_ORIGIN ?? 'https://erpc.superbai.io';

const server = http.createServer((request, response) => {
  const signIn = request.method === 'POST' && /\/api\/auth\/sign-in\//u.test(request.url ?? '');
  const headers = { ...request.headers, 'x-forwarded-for': signIn ? address() : stable, 'x-forwarded-proto': 'https' };
  // The application accepts a write from its own public origin (CSRF check), as the browser sends through Caddy.
  if (headers.origin) headers.origin = PUBLIC_ORIGIN;
  const upstream = http.request({ host: '127.0.0.1', port: target, path: request.url, method: request.method, headers }, (reply) => {
    response.writeHead(reply.statusCode ?? 502, reply.headers);
    reply.pipe(response);
  });
  upstream.on('error', () => {
    response.writeHead(502).end();
  });
  request.pipe(upstream);
});
server.on('upgrade', (request, socket, head) => {
  const upstream = net.connect(target, '127.0.0.1', () => {
    const lines = [`${request.method} ${request.url} HTTP/1.1`];
    for (const [name, value] of Object.entries({ ...request.headers, 'x-forwarded-for': stable })) lines.push(`${name}: ${value}`);
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});
server.listen(listen, '127.0.0.1', () => console.log(`proxy on 127.0.0.1:${listen} -> ${target}`));
