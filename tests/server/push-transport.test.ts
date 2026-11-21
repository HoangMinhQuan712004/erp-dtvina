// @vitest-environment node
import { createECDH } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createWebPushService,
  parseRetryAfter,
  sendPushRequest,
  MAX_RETRY_AFTER_MS,
  type PushResponse,
} from '@nocobase/app-plugin-notification-web-push/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startPushService, subscription } from './push-stand-in.js';

/**
 * The patched Web Push transport (patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch, see
 * .agents/rules/notifications.md): one connection and one VAPID signature serve many devices, Retry-After reaches the
 * retry schedule, and an expired subscription is removed and reported as the recipient's. The push service is the
 * local stand-in; nothing leaves the machine.
 */
const vapid = createECDH('prime256v1');
vapid.generateKeys();
const config = {
  privateKey: vapid.getPrivateKey().toString('hex'),
  contact: 'mailto:push-transport@example.invalid',
};
const payload = { title: 'Thử', body: '', url: '/main/', dedupeKey: 'k' };
const signal = new AbortController().signal;

let scratch: string;
let push: Awaited<ReturnType<typeof startPushService>>;
beforeAll(async () => {
  scratch = mkdtempSync(path.join(tmpdir(), 'erp2-push-transport-'));
  push = await startPushService(scratch, 0);
});
afterAll(() => {
  push?.close();
  rmSync(scratch, { recursive: true, force: true });
});

describe('sendPushRequest', () => {
  it('reuses one connection and one VAPID signature across devices', async () => {
    await push.configure(0);
    const answers: PushResponse[] = [];
    for (let index = 0; index < 5; index += 1)
      answers.push(
        await sendPushRequest(
          subscription(`device-${index}`),
          payload,
          config as never,
          signal,
        ),
      );
    expect(answers).toEqual(Array.from({ length: 5 }, () => ({ status: 201 })));
    const stats = await push.stats();
    expect(stats).toMatchObject({
      requests: 5,
      connections: 1,
      signatures: 1,
      malformed: 0,
    });
  });

  it("returns the service's Retry-After with a 429", async () => {
    await push.configure(0);
    expect(
      await sendPushRequest(
        subscription('busy-device'),
        payload,
        config as never,
        signal,
      ),
    ).toEqual({ status: 429, retryAfterMs: 1000 });
    expect(
      await sendPushRequest(
        subscription('down-device'),
        payload,
        config as never,
        signal,
      ),
    ).toEqual({ status: 503 });
  });
});

describe('parseRetryAfter', () => {
  it('reads seconds and HTTP dates, clamped, and ignores anything else', () => {
    const now = Date.parse('2026-11-21T10:00:00Z');
    expect(parseRetryAfter('120', now)).toBe(120_000);
    expect(parseRetryAfter('Sat, 21 Nov 2026 10:00:30 GMT', now)).toBe(30_000);
    expect(parseRetryAfter('Sat, 21 Nov 2026 09:00:00 GMT', now)).toBe(0);
    expect(parseRetryAfter('999999', now)).toBe(MAX_RETRY_AFTER_MS);
    expect(parseRetryAfter('soon', now)).toBeUndefined();
    expect(parseRetryAfter(undefined, now)).toBeUndefined();
  });
});

describe('deliver', () => {
  const row = {
    id: 'device-1',
    userId: 'user-1',
    name: 'laptop',
    locale: 'vi-VN',
    enabled: true,
  };
  const deliver = async (answer: number | PushResponse) => {
    const removed: string[] = [];
    const service = createWebPushService({
      subscriptions: {
        get: () => Promise.resolve(row),
        open: () => subscription('unused'),
        remove: (_userId: string, id: string) => {
          removed.push(id);
          return Promise.resolve(true);
        },
      } as never,
      notifications: () => undefined as never,
      base: '/main',
      transport: () => Promise.resolve(answer),
    });
    const result = await service.deliver(
      {
        device: { id: row.id, userId: row.userId },
        message: { title: 'Thử', url: '/main/inbox', dedupeKey: 'k' },
      } as never,
      signal,
    );
    return { result, removed };
  };

  it('retries a 429 or 5xx no sooner than Retry-After', async () => {
    expect(
      (await deliver({ status: 429, retryAfterMs: 2000 })).result,
    ).toMatchObject({
      status: 'failed',
      disposition: 'same_provider',
      retryAfterMs: 2000,
      error: { category: 'rate_limit' },
    });
    const down = (await deliver({ status: 503 })).result;
    expect(down).toMatchObject({
      status: 'failed',
      disposition: 'same_provider',
    });
    expect(down).not.toHaveProperty('retryAfterMs');
    // A plain status, as an older transport answers, still works.
    expect((await deliver(500)).result).toMatchObject({
      disposition: 'same_provider',
    });
  });

  it('removes an expired device and reports it as the recipient, without retrying', async () => {
    for (const status of [404, 410]) {
      const { result, removed } = await deliver({ status, retryAfterMs: 1000 });
      expect(removed).toEqual(['device-1']);
      expect(result).toMatchObject({
        status: 'failed',
        disposition: 'never',
        error: { category: 'recipient' },
      });
      expect(result).not.toHaveProperty('retryAfterMs');
    }
    expect((await deliver(201)).result).toEqual({ status: 'accepted' });
  });
});
