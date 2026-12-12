import { describe, expect, it } from 'vitest';

import { soatLam } from '../../client/locales/soat-lam/en-US.js';
import { labelOf } from '../../client/pages/settings/audit/detail-keys.js';
import { groupRows } from '../../client/pages/settings/audit/grouping.js';
import type { AuditLabels } from '../../client/pages/settings/audit/labels.js';
import type { AuditEvent } from '../../client/pages/settings/audit/model.js';
import {
  describeEvent,
  pieceText,
} from '../../client/pages/settings/audit/sentence.js';

// The labels the sentences need, with the English words of the new locale group and no other catalogue.
const sentences = soatLam.audit.s as Record<string, string>;
const labels = {
  t: (key: string, vars: Record<string, unknown> = {}) =>
    (sentences[key.replace('soatLam.audit.s.', '')] ?? key).replace(
      /\{\{(\w+)\}\}/gu,
      (_, name: string) => String(vars[name] ?? ''),
    ),
  known: (_key: string, fallback: string) => fallback,
  objectType: (code: string) => code,
  objectLabel: (event: AuditEvent) => event.objectLabel,
} as unknown as AuditLabels;

const event = (over: Partial<AuditEvent>): AuditEvent =>
  ({
    id: 'e1',
    occurredAt: '2026-12-12T08:00:00.000Z',
    category: 'admin',
    actorType: 'user',
    actorId: 'u1',
    action: 'x',
    objectType: 'x',
    objectId: 'o1',
    objectLabel: null,
    changes: null,
    result: 'success',
    ...over,
  }) as AuditEvent;

const say = (over: Partial<AuditEvent>, scenario?: string) =>
  pieceText(
    describeEvent(
      labels,
      event(over),
      scenario ? { scenarioName: () => scenario } : {},
    ) ?? [],
  );

describe('audit sentences name the exact change', () => {
  it('says which channel of which notification type went on or off', () => {
    const row = {
      action: 'notification.scenarioSwitch',
      objectLabel: 'erp2.approval.assigned › inbox',
      changes: { fields: { enabled: { from: true, to: false } } },
    };
    expect(say(row, 'New approval')).toBe(
      'turned off inbox for “New approval”',
    );
    expect(
      say(
        { ...row, changes: { fields: { enabled: { from: false, to: true } } } },
        'New approval',
      ),
    ).toBe('turned on inbox for “New approval”');
  });

  it('says what changed in a numbering setting and its counter', () => {
    expect(
      say({
        action: 'numbering.settingsUpdate',
        objectLabel: 'Auto reconciliation',
        changes: { fields: { manualNumber: { from: true, to: false } } },
      }),
    ).toBe('stopped manual numbers for Auto reconciliation');
    expect(
      say({
        action: 'numbering.counterSet',
        objectLabel: 'Auto reconciliation: DTTD-00001',
        changes: { fields: { next: { from: 13, to: 14 } } },
      }),
    ).toBe(
      'set the next number of Auto reconciliation: DTTD-00001 from 13 to 14',
    );
  });

  it('says which template became the default and what a role gained or lost', () => {
    expect(
      say({
        action: 'print.templateDefault',
        objectLabel: 'Internal invoice',
        changes: { fields: { isDefault: { from: false, to: true } } },
      }),
    ).toBe('made Internal invoice the default print template');
    expect(
      say({
        action: 'permission.roleUpdate',
        objectLabel: 'Storekeeper',
        changes: {
          details: {
            documents: [
              {
                type: 'purchaseInvoice',
                before: { actions: ['edit'] },
                after: { actions: ['view', 'edit'] },
              },
              {
                type: 'letterHead',
                before: { actions: ['view'] },
                after: { actions: [] },
              },
            ],
          },
        },
      }),
    ).toBe(
      'changed the permissions of role Storekeeper: purchaseInvoice: added View; letterHead: removed View',
    );
  });

  it('says from and to for one changed field and leaves a row it has no case for alone', () => {
    expect(
      say({
        action: 'accounting.companyUpdate',
        objectLabel: 'Minh An',
        changes: { fields: { address: { from: 'Old street', to: null } } },
      }),
    ).toBe('cleared Address of Minh An (was Old street)');
    expect(describeEvent(labels, event({ action: 'record.view' }))).toBeNull();
  });
});

describe('a field key is named in words', () => {
  it('falls back to the company form label before the key made readable', () => {
    const catalogue: Record<string, string> = {
      'accounting.company.fields.createChartOfAccountsBasedOn':
        'Build the chart of accounts from',
      'audit.detail.keys.email': 'Email',
    };
    const known = (key: string, fallback: string) => catalogue[key] ?? fallback;
    expect(labelOf(known, 'createChartOfAccountsBasedOn')).toBe(
      'Build the chart of accounts from',
    );
    expect(labelOf(known, 'email')).toBe('Email');
    expect(labelOf(known, 'removedAssignments')).toBe('Removed assignments');
  });
});

describe('identical rows in a row are one line', () => {
  const at = (id: string, minute: number, over: Partial<AuditEvent> = {}) =>
    event({
      id,
      occurredAt: `2026-12-12T08:${String(minute).padStart(2, '0')}:00.000Z`,
      ...over,
    });
  const same = () => 'same';

  it('folds a run into its first row and opens it on demand', () => {
    const rows = [at('a', 10), at('b', 9), at('c', 8)];
    const closed = groupRows(rows, same, new Set());
    expect(closed.shown.map((row) => row.id)).toEqual(['a']);
    expect(closed.info.get('a')).toMatchObject({ head: true, count: 3 });
    const open = groupRows(rows, same, new Set(['a']));
    expect(open.shown.map((row) => row.id)).toEqual(['a', 'b', 'c']);
    expect(open.info.get('b')).toMatchObject({ head: false, headId: 'a' });
  });

  it('keeps apart a different person, a different sentence and a gap of more than five minutes', () => {
    const rows = [
      at('a', 40),
      at('b', 39, { actorId: 'u2' }),
      at('c', 38),
      at('d', 20),
    ];
    const { shown, info } = groupRows(
      rows,
      (row) => (row.id === 'c' ? 'other' : 'same'),
      new Set(),
    );
    expect(shown.map((row) => row.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(info.size).toBe(0);
  });
});
