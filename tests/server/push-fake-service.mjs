// A stand-in Web Push service for tests/server/web-push-performance.test.ts, run in a child process so its work is not
// counted as the application's. It answers HTTPS on 127.0.0.1 with the certificate it is given (named for the real
// push host the subscriptions use, which the test's agent connects here instead). Nothing leaves the machine.
//
// The endpoint path picks the answer: `/fcm/send/gone-…` 410, `/fcm/send/missing-…` 404, `/fcm/send/busy-…` 429 with
// `Retry-After: 1`, `/fcm/send/down-…` 503, anything else 201 after the configured latency.
import { Buffer } from 'node:buffer';
import { createServer } from 'node:https';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { setTimeout } from 'node:timers';

let latencyMs = 0;
let inFlight = 0;
let stats;
const reset = () => {
  stats = {
    requests: 0,
    /** TLS connections opened: one per request means keep-alive is not reused. */
    connections: 0,
    maxInFlight: 0,
    statuses: {},
    /** Requests that do not look like an aes128gcm Web Push message signed with VAPID. */
    malformed: 0,
    /** Distinct VAPID Authorization headers seen: one per push service means the signature is reused. */
    signatures: new Set(),
    /** Hit times (ms since reset) per endpoint, for the endpoints whose answer is not 201. */
    hits: {},
    firstAt: undefined,
    lastAt: undefined,
  };
  stats.started = performance.now();
};
reset();

const answer = (path) => {
  const id = path.slice('/fcm/send/'.length);
  if (id.startsWith('gone-')) return [410, {}];
  if (id.startsWith('missing-')) return [404, {}];
  if (id.startsWith('busy-')) return [429, { 'retry-after': '1' }];
  if (id.startsWith('down-')) return [503, {}];
  return [201, {}];
};

process.once('message', ({ key, cert }) => {
  const server = createServer({ key, cert }, (request, response) => {
    inFlight += 1;
    stats.requests += 1;
    stats.maxInFlight = Math.max(stats.maxInFlight, inFlight);
    const at = Math.round(performance.now() - stats.started);
    stats.firstAt ??= at;
    let bytes = 0;
    request.on('data', (chunk) => {
      bytes += Buffer.byteLength(chunk);
    });
    request.on('end', () => {
      if (
        request.method !== 'POST' ||
        request.headers['content-encoding'] !== 'aes128gcm' ||
        !/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/u.test(
          request.headers.authorization ?? '',
        ) ||
        !request.headers.ttl ||
        bytes < 103
      )
        stats.malformed += 1;
      stats.signatures.add(request.headers.authorization);
      const [status, headers] = answer(request.url ?? '');
      if (status !== 201) (stats.hits[request.url] ??= []).push(at);
      const finish = () => {
        stats.statuses[status] = (stats.statuses[status] ?? 0) + 1;
        stats.lastAt = Math.round(performance.now() - stats.started);
        inFlight -= 1;
        response.writeHead(status, headers).end();
      };
      if (status === 201 && latencyMs > 0) setTimeout(finish, latencyMs);
      else finish();
    });
  });
  server.on('secureConnection', () => {
    stats.connections += 1;
  });
  server.keepAliveTimeout = 60_000;
  server.listen(0, '127.0.0.1', () => {
    process.send({ ready: true, port: server.address().port });
  });
  process.on('message', (message) => {
    if (message.op === 'configure') {
      latencyMs = message.latencyMs ?? 0;
      reset();
      process.send({ id: message.id });
    } else if (message.op === 'stats') {
      process.send({
        id: message.id,
        stats: { ...stats, signatures: stats.signatures.size, inFlight },
      });
    }
  });
});
