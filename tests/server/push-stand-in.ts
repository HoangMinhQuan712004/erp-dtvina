import { execFileSync, fork, type ChildProcess } from 'node:child_process';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { connect } from 'node:tls';

/**
 * A stand-in Web Push service for tests (`push-fake-service.mjs` in a child process, see its header for the answers by
 * endpoint) and an https agent installed as this process's global agent that connects the real push host's name to
 * it, trusting only the certificate made for the run. `rttMs` delays every answer by one round trip and every new
 * connection by two more (TCP and TLS 1.3). Nothing leaves the machine.
 */
export const PUSH_HOST = 'fcm.googleapis.com';

export interface FakeStats {
  requests: number;
  connections: number;
  maxInFlight: number;
  inFlight: number;
  statuses: Record<string, number>;
  malformed: number;
  signatures: number;
  hits: Record<string, number[]>;
  firstAt?: number;
  lastAt?: number;
}

/** The stand-in push service in its own process, with a certificate for the push host made for this run. */
export async function startPushService(scratch: string, rttMs: number) {
  const key = path.join(scratch, 'key.pem');
  const cert = path.join(scratch, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      `/CN=${PUSH_HOST}`,
      '-addext',
      `subjectAltName=DNS:${PUSH_HOST}`,
    ],
    { stdio: 'ignore' },
  );
  const child: ChildProcess = fork(
    path.join(import.meta.dirname, 'push-fake-service.mjs'),
    { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] },
  );
  const pending = new Map<string, (value: unknown) => void>();
  const port = await new Promise<number>((resolve) => {
    child.on('message', (message: Record<string, unknown>) => {
      if (message.ready) resolve(message.port as number);
      const waiting = pending.get(message.id as string);
      pending.delete(message.id as string);
      waiting?.(message.stats);
    });
    child.send({
      key: readFileSync(key, 'utf8'),
      cert: readFileSync(cert, 'utf8'),
    });
  });
  const call = <T>(message: Record<string, unknown>) =>
    new Promise<T>((resolve) => {
      const id = randomUUID();
      pending.set(id, resolve as (value: unknown) => void);
      child.send({ id, ...message });
    });
  // The default agent's options (Node 19+), connecting the push host to the stand-in and trusting only its certificate.
  const ca = readFileSync(cert, 'utf8');
  class StandInAgent extends https.Agent {
    override createConnection(
      options: Record<string, unknown>,
      callback?: (error: Error | null, socket: Duplex) => void,
    ): Duplex {
      if (options.host !== PUSH_HOST)
        throw new Error(`Unexpected push host ${String(options.host)}`);
      const open = () =>
        connect({
          ...options,
          host: '127.0.0.1',
          port,
          servername: PUSH_HOST,
          ca,
        });
      if (!rttMs || !callback) return open();
      // TCP and TLS 1.3 handshakes: two round trips before the request can go.
      setTimeout(() => callback(null, open()), rttMs * 2);
      return undefined as unknown as Duplex;
    }
  }
  const original = https.globalAgent;
  https.globalAgent = new StandInAgent({
    keepAlive: true,
    timeout: 5000,
    scheduling: 'lifo',
  });
  return {
    configure: (latencyMs: number) => call({ op: 'configure', latencyMs }),
    stats: () => call<FakeStats>({ op: 'stats' }),
    close: () => {
      https.globalAgent.destroy();
      https.globalAgent = original;
      child.kill();
    },
  };
}

/** A browser-shaped subscription on the push host: a fresh P-256 public key and 16-byte auth secret. */
export function subscription(id: string) {
  const key = createECDH('prime256v1');
  key.generateKeys();
  return {
    endpoint: `https://${PUSH_HOST}/fcm/send/${id}`,
    expirationTime: null,
    keys: {
      p256dh: key.getPublicKey().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  };
}
