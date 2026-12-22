import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SecurityPage from '../../client/pages/me/security.js';
import {
  buildChecks,
  checkedCount,
  todoCount,
  type CheckInput,
} from '../../client/pages/me/check-model.js';
import { passwordStrength } from '../../client/pages/me/password-strength.js';
import type { PersonalKey } from '../../client/pages/me/api-keys/shared.js';
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';

const renderAuthenticatedClient = createAuthenticatedClientRenderer();

// Kiểm tra bảo mật (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md). The model is checked on its own; the page runs
// against the real in-process server, which answers only the signed-in person's own devices, keys and sign-ins.

const DAY = 86_400_000;
const key = (over: Partial<PersonalKey>): PersonalKey => ({
  id: 'k1',
  name: 'Power BI',
  start: null,
  createdAt: new Date(Date.now() - 20 * DAY).toISOString(),
  expiresAt: new Date(Date.now() + 100 * DAY).toISOString(),
  lastUsedAt: new Date().toISOString(),
  enabled: true,
  permissions: null,
  ...over,
});
const device = (over = {}) => ({
  key: 'd',
  browser: 'Firefox',
  os: 'Windows',
  place: '113.22.4.0/24',
  sessions: 1,
  sessionIds: ['s'],
  lastActiveAt: new Date().toISOString(),
  firstSeenAt: new Date().toISOString(),
  current: false,
  isNew: false,
  answer: 'mine' as const,
  ip: null,
  ...over,
});
const base: CheckInput = {
  initialPassword: null,
  accounts: [
    {
      id: 'a',
      providerId: 'credential',
      accountId: 'x',
      updatedAt: new Date(),
    },
  ],
  providers: [],
  devices: [device()],
  keys: [key({})],
  failed: { count: 0, lastAt: null },
};

describe('the checks', () => {
  it('has nothing to do for an account in order, and counts the five looked at', () => {
    const checks = buildChecks(base);
    expect(checks.map((check) => check.id).sort()).toEqual(
      ['devices', 'failed', 'keys', 'method', 'password'].sort(),
    );
    expect(todoCount(checks)).toBe(0);
    expect(checkedCount(checks)).toBe(5);
  });

  it('puts what is to do first: an administrator password, a new device, a key about to end', () => {
    const checks = buildChecks({
      ...base,
      initialPassword: { setAt: new Date().toISOString(), setByName: 'Admin' },
      devices: [device({ isNew: true, answer: null })],
      keys: [key({ expiresAt: new Date(Date.now() + 3 * DAY).toISOString() })],
    });
    expect(todoCount(checks)).toBe(3);
    expect(checks.slice(0, 3).every((check) => check.tone === 'todo')).toBe(
      true,
    );
    expect(checks.find((check) => check.id === 'keys')?.keyState).toBe(
      'expiresSoon',
    );
  });

  it('leaves out a check whose source could not be read, and a person with no key', () => {
    const checks = buildChecks({
      ...base,
      devices: null,
      keys: [],
      failed: null,
    });
    expect(checks.map((check) => check.id)).toEqual(['password', 'method']);
  });

  it('offers linking as a tip that is not work, only when a provider is not linked', () => {
    const checks = buildChecks({
      ...base,
      providers: [{ id: 'google', title: 'Google' }],
    });
    const tip = checks.at(-1);
    expect(tip).toMatchObject({ id: 'link', tone: 'tip' });
    expect(todoCount(checks)).toBe(0);
    expect(checkedCount(checks)).toBe(5);
  });

  it('turns three wrong passwords in 30 days into something to do, but not one or two', () => {
    const at = (count: number) =>
      buildChecks({ ...base, failed: { count, lastAt: null } }).find(
        (check) => check.id === 'failed',
      )?.tone;
    expect([at(0), at(2), at(3)]).toEqual(['ok', 'ok', 'todo']);
  });
});

describe('the strength of a new password', () => {
  it('goes from nothing to strong with length and variety', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('abc')).toBe(0);
    expect(passwordStrength('abcdefgh')).toBe(1);
    expect(passwordStrength('Abcdefgh12!x')).toBe(4);
  });
});

describe('Kiểm tra bảo mật', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
  });

  it('opens with a headline and the rows, and the password is changed in a dialog from its row', async () => {
    await renderAuthenticatedClient(<SecurityPage />);
    const user = userEvent.setup();
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Security check/ }),
    ).toBeVisible();
    expect(await screen.findByTestId('check-headline')).toBeVisible();
    // The old form is gone from the page: the password is a row with one button.
    expect(screen.queryByLabelText('Current password')).toBeNull();
    await user.click(
      await screen.findByRole('button', { name: 'Change password' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Current password')).toBeVisible();
    await user.type(within(dialog).getByLabelText('Current password'), 'a');
    await user.type(within(dialog).getByLabelText('New password'), 'abc12345');
    await user.type(
      within(dialog).getByLabelText('Repeat the new password'),
      'abc1234',
    );
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'The two passwords differ',
    );
    expect(within(dialog).getByTestId('password-strength')).toBeVisible();
  });

  it('opens the password dialog at once when the avatar menu sends ?change=password', async () => {
    await renderAuthenticatedClient(<SecurityPage />, {
      route: '/me/security?change=password',
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Current password')).toBeVisible();
  });
});
