// The new-key drawer's decisions (ca-nhan-v4, 04-tao-khoa): where permissions start, which expiry is blocked, what the
// result column says. Pure functions of what the server answered.
import { describe, expect, it } from 'vitest';

import {
  ceilingParts,
  defaultExpiry,
  endsOn,
  expiryChoices,
  summarize,
  trialCommand,
  viewGrants,
  type AccessModule,
  type GrantableEntry,
} from '../../client/pages/me/api-keys/create-model.js';

const entry = (
  id: string,
  actions: GrantableEntry['actions'],
): GrantableEntry => ({ resource: { type: 'composite', id }, actions });
const view = { action: 'view', humanOnly: null };
const grantable: GrantableEntry[] = [
  entry('doc.invoice', [view, { action: 'create', humanOnly: null }]),
  entry('doc.journal', [view]),
  entry('doc.customer', [view]),
  entry('doc.secret', [{ action: 'view', humanOnly: null, risk: 'high' }]),
];
const modules: AccessModule[] = [
  {
    subsystem: 'accounting',
    types: [
      { type: 'invoice', title: 'a', actions: ['view', 'create'] },
      { type: 'journal', title: 'b', actions: ['view'] },
      { type: 'secret', title: 'c', actions: ['view'] },
    ],
  },
  {
    subsystem: 'sales',
    types: [{ type: 'customer', title: 'd', actions: ['view', 'delete'] }],
  },
];

describe('Chỉ xem', () => {
  it('gives the view action alone on the viewable types of the chosen modules', () => {
    const grants = viewGrants(modules, new Set(['accounting']), grantable);
    expect(grants.map((grant) => grant.resource.id)).toEqual([
      'doc.invoice',
      'doc.journal',
    ]);
    expect(grants.every((grant) => grant.actions.length === 1)).toBe(true);
    expect(grants[0].actions[0].action).toBe('view');
  });

  it('gives nothing when no module is chosen, and follows the choice', () => {
    expect(viewGrants(modules, new Set(), grantable)).toEqual([]);
    expect(
      viewGrants(modules, new Set(['accounting', 'sales']), grantable),
    ).toHaveLength(3);
  });
});

describe('expiry', () => {
  it('starts on the longest the company allows', () => {
    expect(defaultExpiry(90, 30)).toBe(90);
    expect(defaultExpiry(100, 30)).toBe(90);
    expect(defaultExpiry(null, 90)).toBe(90);
    expect(defaultExpiry(10, 90)).toBe(10);
  });

  it('marks a choice over the limit and Never, rather than leaving them out', () => {
    const choices = expiryChoices(90, false);
    expect(choices.map((choice) => choice.days)).toEqual([
      30,
      90,
      180,
      365,
      null,
    ]);
    expect(
      choices.filter((choice) => choice.disabled).map((c) => c.days),
    ).toEqual([180, 365, null]);
    expect(expiryChoices(null, true).some((choice) => choice.disabled)).toBe(
      false,
    );
    expect(expiryChoices(null, false).at(-1)?.disabled).toBe(true);
  });

  it('computes the date a key ends', () => {
    const now = new Date(2026, 11, 13);
    expect(endsOn(90, now)?.toDateString()).toBe(
      new Date(2027, 2, 13).toDateString(),
    );
    expect(endsOn(null, now)).toBeNull();
  });
});

describe('the result column', () => {
  it('counts objects by kind of action', () => {
    const grants = viewGrants(modules, new Set(['accounting']), grantable);
    const summary = summarize(grants, 10);
    expect(summary.objects).toEqual({ view: 2, write: 0, delete: 0, other: 0 });
    expect(summary.total).toBe(2);
    expect(summary.held).toBe(10);
    const more = summarize(
      [
        {
          resource: { type: 'composite', id: 'doc.invoice' },
          actions: [{ action: 'view' }, { action: 'create' }],
        },
      ] as never,
      10,
    );
    expect(more.objects).toMatchObject({ view: 1, write: 1 });
  });

  it('prints a command with a placeholder, never a key', () => {
    const command = trialCommand('https://erp.test', '/main/api');
    expect(command).toContain('x-api-key: <API_KEY>');
    expect(command).toContain('https://erp.test/main/api/swagger');
  });

  it('lists the most a key can do per module from what the person holds', () => {
    expect(ceilingParts(modules)).toEqual([
      { module: 'accounting', classes: ['view', 'write'] },
      { module: 'sales', classes: ['view', 'delete'] },
    ]);
  });
});
