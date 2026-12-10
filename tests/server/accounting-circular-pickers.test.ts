// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * A company keeps its books under one circular, so no picker of a report form offers a form of the other one: the form of the notes,
 * the reports sent by email, the reports a print template can be for, and the print templates themselves.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const CIRCULARS = [
  {
    chart: 'vn_tt99_2025',
    other: 'tt133',
    notes: ['b09dn', 'b09dnklt', 'b09aq1', 'b09aq2', 'b09aq3', 'b09aq4'],
  },
  {
    chart: 'vn_tt133_2016',
    other: 'tt99',
    notes: ['b09dnn', 'b09dnnklt', 'b09dnsn'],
  },
];

for (const { chart, other, notes } of CIRCULARS)
  test(`a company on ${chart} is offered only its own forms`, async ({
    testApp,
  }) => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const loaded = await admin.fetch('/accounting/charts/load', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: JSON.stringify({ template: chart }),
    });
    expect(loaded.status).toBe(200);
    const read = async <T>(url: string): Promise<T> => {
      const response = await admin.fetch(url);
      expect(response.status).toBe(200);
      return (await response.json()) as T;
    };

    const type = await read<{
      data: { fields: { name: string; options?: { value: string }[] }[] };
    }>('/documents/financialNote');
    expect(
      type.data.fields
        .find((field) => field.name === 'noteForm')
        ?.options?.map((option) => option.value),
    ).toEqual(notes);

    const email = await read<{ reportKeys: string[] }>(
      '/accounting/autoEmailReports',
    );
    expect(email.reportKeys).toContain('generalLedger');
    expect(email.reportKeys.filter((key) => key.startsWith(other))).toEqual([]);

    const targets = await read<{ data: { reports: { key: string }[] } }>(
      '/print/targets',
    );
    const keys = targets.data.reports.map((report) => report.key);
    expect(keys.some((key) => key.startsWith('tt'))).toBe(true);
    expect(keys.filter((key) => key.startsWith(`${other}.`))).toEqual([]);

    const templates = await read<{
      data: { id: string; targetKind: string; targetKey: string }[];
    }>('/print/templates');
    expect(templates.data.length).toBeGreaterThan(0);
    expect(
      templates.data.filter(
        (template) =>
          template.targetKey.startsWith(`${other}.`) ||
          // The Phiếu thu and Phiếu chi exist once for each circular.
          (template.id.startsWith('seed-paymentEntry.') &&
            template.id.endsWith('.tt133') !== (other === 'tt99')),
      ),
    ).toEqual([]);
  });
