import { describe, expect, it } from 'vitest';

import {
  attentionItems,
  isFreshInstall,
  missingCompanyFields,
  splitLead,
  type AttentionInput,
} from '../../client/pages/settings/settings-attention.js';

const TO = {
  organization: '/settings/organization',
  users: '/settings/users',
  channels: '/settings/notifications/channels',
  company: '/settings/accounting/company',
};
const COMPANY = {
  companyName: 'Minh An',
  taxId: '0109876543',
  address: 'Hà Nội',
};

const input = (more: Partial<AttentionInput> = {}): AttentionInput => ({
  to: TO,
  company: COMPANY,
  users: { total: 12, withoutUnit: 0 },
  ...more,
});

describe('the things System settings says need a look', () => {
  it('says nothing when everything is fine', () => {
    expect(attentionItems(input())).toEqual([]);
  });

  it('puts documents stuck in a unit first, names the unit and opens it', () => {
    const items = attentionItems(
      input({
        stuck: {
          documents: 5,
          units: 2,
          items: [
            {
              unitId: 'u1',
              title: 'Tổ A',
              documents: 2,
              reasons: ['noReceiver'],
            },
            {
              unitId: 'u2',
              title: 'Tổ B',
              documents: 3,
              reasons: ['noHead', 'noReceiver'],
            },
          ],
        },
        users: { total: 12, withoutUnit: 5 },
      }),
    );
    expect(items[0]).toMatchObject({
      row: 'settingsOrganization',
      to: '/settings/organization?u=u2',
      button: 'settingsAttention.stuck.button.setHead',
      say: {
        key: 'settingsAttention.stuck.unit.noHead',
        params: { count: 3, unit: 'Tổ B' },
      },
    });
    expect(items[0]!.lead?.extra?.params).toEqual({ count: 1 });
    // The people in no unit are the second thing of the same row.
    expect(items[1]).toMatchObject({
      row: 'settingsOrganization',
      to: '/settings/organization?v=nounit',
    });
    const { lead, rows, more } = splitLead(items);
    expect(lead).toBe(items[0]);
    expect(rows.map((row) => row.row)).toEqual(['settingsOrganization']);
    expect(more).toBe(0);
  });

  it('counts only expired invitations and people who have no push device, and only when push is set up', () => {
    const items = attentionItems(
      input({
        expiredInvitations: 2,
        push: { withoutDevice: 78, configured: true },
      }),
    );
    expect(items.map((item) => [item.row, item.to])).toEqual([
      ['settingsUsers', '/settings/users/invitations'],
      ['notificationManagement', '/settings/notifications/channels'],
    ]);
    // The row's button sends the reminder on the spot (the same action as Notifications › Channels).
    expect(items[1]?.action).toBe('pushReminder');
    expect(items[0]?.action).toBeUndefined();
    expect(
      attentionItems(input({ push: { withoutDevice: 78, configured: false } })),
    ).toEqual([]);
    expect(
      attentionItems(input({ push: { withoutDevice: 0, configured: true } })),
    ).toEqual([]);
  });

  it('asks for the tax ID and address, and a new installation starts there', () => {
    expect(missingCompanyFields({ ...COMPANY, taxId: ' ' })).toEqual(['taxId']);
    const late = attentionItems(
      input({ company: { ...COMPANY, address: null } }),
    );
    expect(late[0]).toMatchObject({ kind: 'warn', row: 'accountingCompany' });
    expect(late[0]!.lead?.label).toBe('settingsAttention.company.label');

    const fresh = input({
      company: { companyName: 'Công ty của tôi' },
      users: { total: 1, withoutUnit: 1 },
    });
    expect(isFreshInstall(fresh)).toBe(true);
    const items = attentionItems(fresh);
    expect(items.map((item) => [item.row, item.kind])).toEqual([
      ['accountingCompany', 'todo'],
      ['settingsUsers', 'todo'],
    ]);
    expect(items[0]!.lead?.label).toBe('settingsAttention.fresh.label');
    // One person with no unit is no news on a new installation.
    expect(items.some((item) => item.row === 'settingsOrganization')).toBe(
      false,
    );
  });

  it('says a new installation has no units and no roles, each with its own button', () => {
    const items = attentionItems(
      input({
        company: COMPANY,
        users: { total: 1, withoutUnit: 1 },
        units: 0,
        roles: 0,
        to: { ...TO, permissions: '/settings/permissions' },
      }),
    );
    expect(items.map((item) => [item.row, item.kind, item.to])).toEqual([
      ['settingsOrganization', 'todo', '/settings/organization/units/new'],
      ['settingsPermissions', 'todo', '/settings/permissions/roles/new'],
      ['settingsUsers', 'todo', '/settings/users/create'],
    ]);
    // An installation that has units and roles says nothing about them.
    expect(
      attentionItems(input({ units: 3, roles: 2 })).map((item) => item.row),
    ).toEqual([]);
  });

  it('is silent about what it was not told, so a module the viewer cannot open adds nothing', () => {
    expect(
      attentionItems({ to: {}, company: undefined, users: undefined }),
    ).toEqual([]);
  });
});
