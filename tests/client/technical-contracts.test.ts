import { describe, expect, it } from 'vitest';

import {
  findings,
  memberKeyRow,
  statusOf,
  type SystemKey,
} from '../../client/pages/settings/technical/api-keys-model';
import {
  conditionsOf,
  type AuthSettings,
} from '../../client/pages/settings/technical/auth-model';
import {
  rhythmOf,
  scheduleFindings,
  type Schedule,
} from '../../client/pages/settings/technical/schedules-model';
import {
  kindOf,
  verdictOf,
  type Disk,
  type FileStorage,
} from '../../client/pages/settings/technical/storage-model';

/**
 * The pages' reading of answers recorded from the plugins (docs/design/lam-lai-ky-thuat.md). The endpoints themselves
 * are pinned by tests/server/technical-contracts.test.ts against the running plugins; this file pins what the pages
 * make of them (the four verdict sentences and the plain-words conversions).
 */
const NOW = Date.parse('2026-12-12T00:00:00Z');
const day = (n: number): string => new Date(NOW + n * 86_400_000).toISOString();

const key = (over: Partial<SystemKey> = {}): SystemKey => ({
  id: 'k1',
  identityId: 'i1',
  name: 'Máy chấm công',
  description: null,
  start: 'ab12',
  enabled: true,
  createdAt: day(-90),
  expiresAt: null,
  lastUsedAt: day(-1),
  owner: null,
  managedBy: null,
  permissions: { grants: [{ resource: { type: 'collection', id: 'x' } }] },
  ...over,
});

describe('API keys', () => {
  it("lists a member's key with its owner, and does not call a key that acts as its member empty", () => {
    const row = memberKeyRow({
      id: 'm1',
      name: 'Máy của Lan',
      enabled: true,
      createdAt: day(-5),
      expiresAt: null,
      lastUsedAt: day(-1),
      permissions: null,
      member: { id: 'u1', name: 'Lan', disabled: false },
    });
    expect(row.owner).toEqual({ id: 'u1', name: 'Lan' });
    expect(row.personal).toBe(true);
    expect(row.sameAsMember).toBe(true);
    expect(row.identityId).not.toBe('m1');
    expect(findings([row], NOW)).toEqual([]);
  });
  it('names the state of a key', () => {
    expect(statusOf(key(), NOW)).toBe('active');
    expect(statusOf(key({ enabled: false }), NOW)).toBe('off');
    expect(statusOf(key({ expiresAt: day(-1) }), NOW)).toBe('expired');
    expect(statusOf(key({ expiresAt: day(5) }), NOW)).toBe('soon');
  });
  it('lists what needs a look, worst first', () => {
    const list = findings(
      [
        key({ id: 'a', lastUsedAt: day(-60) }),
        key({ id: 'b', expiresAt: day(-2) }),
        key({ id: 'c', permissions: { grants: [] } }),
        key({ id: 'd', enabled: false, expiresAt: day(-2) }),
      ],
      NOW,
    );
    expect(list.map((f) => [f.key.id, f.problem])).toEqual([
      ['b', 'expired'],
      ['c', 'noPermissions'],
      ['a', 'idle'],
    ]);
  });
});

const schedule = (over: Partial<Schedule> = {}): Schedule => ({
  id: 's1',
  key: 'api_keys.idle',
  title: 'Idle keys',
  cron: '0 3 * * *',
  timezone: 'UTC',
  enabled: true,
  targetType: 'job',
  lifecycleState: 'active',
  runCount: 3,
  completedCount: 3,
  scheduleStatus: 'active',
  targetState: 'ready',
  ...over,
});

describe('Scheduled tasks', () => {
  it('turns a cron into plain words', () => {
    const clock = () => '03:00';
    expect(rhythmOf('*/15 * * * *', undefined, clock)).toEqual({
      kind: 'minutes',
      every: 15,
    });
    expect(rhythmOf('7 * * * *', undefined, clock)).toEqual({
      kind: 'hourly',
      minute: 7,
    });
    expect(rhythmOf('0 3 * * *', day(1), clock)).toEqual({
      kind: 'daily',
      time: '03:00',
    });
    expect(rhythmOf('0 3 1 2 *', day(1), clock)).toEqual({ kind: 'cron' });
  });
  it('reports a failed last run and a paused task', () => {
    const found = scheduleFindings({
      data: [
        schedule({ id: 'f', lastRun: { status: 'failed' } }),
        schedule({ id: 'p', enabled: false }),
        schedule({ id: 'ok', lastRun: { status: 'succeeded' } }),
      ],
      meta: { total: 3 },
    });
    expect(found.map((f) => [f.schedule.id, f.problem])).toEqual([
      ['f', 'failed'],
      ['p', 'paused'],
    ]);
  });
});

const disk = (over: Partial<Disk> = {}): Disk => ({
  name: 'default',
  driver: 's3',
  location: {
    path: null,
    outsideApp: false,
    bucket: 'b',
    region: 'r',
    endpointHost: 'h',
  },
  visibility: 'private',
  maxFileSizeMb: 20,
  urls: 'signed',
  isDefault: true,
  complete: true,
  problems: [],
  lastCheck: null,
  ...over,
});
const store = (d: Disk): FileStorage => ({
  defaultDisk: d.name,
  canCheck: true,
  disks: [d],
  usages: [],
});

describe('File storage', () => {
  it('says where files live by the real driver', () => {
    expect(kindOf({ driver: 'fs' })).toBe('server');
    expect(kindOf({ driver: 's3' })).toBe('private');
    expect(kindOf({ driver: 'other' })).toBe('other');
  });
  it('gives the verdict from real data, never the boilerplate', () => {
    expect(verdictOf(store(disk({ complete: false })), []).code).toBe(
      'unfinished',
    );
    expect(
      verdictOf(
        store(disk({ lastCheck: { ok: false, checkedAt: '', steps: [] } })),
        [],
      ).code,
    ).toBe('checkFailed');
    expect(verdictOf(store(disk()), undefined).code).toBe('notChecked');
    expect(
      verdictOf(store(disk()), [{ key: 'storage', level: 'ok' } as never]).code,
    ).toBe('ok');
  });
});

describe('Authentication', () => {
  const settings = (sender: boolean): AuthSettings =>
    ({
      passwordReset: {
        available: false,
        passwordSignIn: true,
        enabled: { value: true },
        sender: { configured: sender },
        publicOrigin: 'https://erp.example',
      },
    }) as unknown as AuthSettings;
  it('does not say the mail sender is fine because a name was written down', () => {
    expect(
      conditionsOf(settings(true), { code: 'notConfigured' } as never)[1],
    ).toMatchObject({ state: 'doubt', why: 'notConfigured' });
    expect(
      conditionsOf(settings(true), { code: 'allFailed' } as never)[1],
    ).toMatchObject({ state: 'doubt', why: 'allFailed' });
    expect(conditionsOf(settings(false), undefined)[1].state).toBe('missing');
    expect(conditionsOf(settings(true), undefined)[1].state).toBe('yes');
  });
});
