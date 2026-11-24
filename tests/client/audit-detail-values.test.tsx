// "Chi tiết thao tác" in words (components.md rule 13, "People do not read JSON"): a row's details, field changes and
// rows read as labelled lines with names from `meta.refs`, never ids or JSON; the raw JSON and tracing ids sit only
// under the folded "Technical information".
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import AuditEventDetail from '../../client/pages/settings/audit/event-detail.js';
import { prettyKey } from '../../client/pages/settings/audit/detail-keys.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/audit-detail-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const event = (changes: unknown, overrides: Record<string, unknown> = {}) => ({
  id: 'e1',
  occurredAt: '2026-11-24T03:04:05.000Z',
  category: 'admin',
  actorType: 'user',
  actorId: 'u1',
  actorName: 'Lan',
  onBehalfOfId: null,
  onBehalfOfName: null,
  action: 'permission.unassign',
  objectType: 'user',
  objectId: 'u7',
  objectLabel: 'Minh',
  changes,
  result: 'success',
  reason: null,
  source: 'ui',
  ip: null,
  userAgent: null,
  deviceType: null,
  os: null,
  browser: null,
  sessionId: null,
  requestId: null,
  importId: null,
  ...overrides,
});

const refs = {
  people: { u7: 'Minh', u8: 'Hoa', u9: 'Sơn' },
  units: { 'KD.BL': 'Tổ bán lẻ', 'KD.DA': 'Tổ dự án' },
  roles: { member: 'Member', 'ke-toan': { key: 'roles.accountant' } },
  types: {},
};

async function renderDetail(body: unknown) {
  await renderWithApp(
    <Routes>
      <Route
        path='/settings/audit/events/:eventId'
        element={<AuditEventDetail />}
      />
    </Routes>,
    {
      route: '/settings/audit/events/e1',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: false, permissions: [] } };
        if (call.path === 'audit/modules') return { data: [] };
        if (call.path === 'audit/events/e1') return body;
        return { data: null };
      }),
    },
  );
  return screen.findByRole('dialog', { name: 'Action details' });
}

/** The value beside a label in the drawer's lines. */
const valueOf = (drawer: HTMLElement, label: string) =>
  within(drawer).getByText(label, { selector: 'dt' }).nextElementSibling
    ?.textContent;

describe('action details in words', () => {
  it('names the role, the person and the reason, and keeps the JSON folded', async () => {
    const user = userEvent.setup();
    const drawer = await renderDetail({
      data: event({
        details: {
          role: 'member',
          subject: { type: 'user', id: 'u7' },
          reason: 'userDeleted',
          removedAssignments: 3,
          route: 'DELETE /api/users/:id',
        },
      }),
      meta: { refs },
    });
    expect(await within(drawer).findByText('Details')).toBeInTheDocument();
    expect(valueOf(drawer, 'Role')).toBe('Member');
    expect(valueOf(drawer, 'Given to')).toBe('Minh');
    expect(valueOf(drawer, 'Reason')).toBe('The account was deleted');
    // A key without a label is shown by its name made readable, never hidden.
    expect(valueOf(drawer, 'Assignments removed')).toBe('3');
    // No id, no JSON outside the fold.
    expect(within(drawer).queryByText(/"subject"/u)).toBeNull();
    expect(within(drawer).queryByText(/u7/u)).toBeNull();
    expect(within(drawer).queryByText('DELETE /api/users/:id')).toBeNull();
    await user.click(
      within(drawer).getByRole('button', { name: 'Technical information' }),
    );
    expect(
      await within(drawer).findByText('DELETE /api/users/:id'),
    ).toBeVisible();
    expect(within(drawer).getByText('Raw data (JSON)')).toBeInTheDocument();
    expect(within(drawer).getByText(/"subject"/u)).toBeInTheDocument();
  });

  it('reads a move and field changes as before → after with names, and rows by name', async () => {
    const drawer = await renderDetail({
      data: event(
        {
          fields: {
            unitId: { from: 'KD.BL', to: 'KD.DA' },
            headId: { from: 'u8', to: 'u9' },
            sortOrder: { from: 1, to: 2 },
          },
          details: {
            fromTitle: 'Tổ bán lẻ',
            toTitle: 'Tổ dự án',
            primary: true,
            unknownThing: 'x',
          },
          rows: { members: { added: ['u8'], removed: [], changed: [] } },
        },
        { action: 'org.memberTransfer' },
      ),
      meta: { refs },
    });
    expect(await within(drawer).findByText('Changes')).toBeInTheDocument();
    expect(valueOf(drawer, 'Unit')).toMatch(
      /Tổ bán lẻ\s*→\s*becomes\s*Tổ dự án/u,
    );
    expect(valueOf(drawer, 'Head')).toMatch(/Hoa.*Sơn/u);
    expect(valueOf(drawer, 'Order')).toMatch(/1.*2/u);
    // The move is said once, by the field change.
    expect(within(drawer).queryByText('Move', { selector: 'dt' })).toBeNull();
    expect(valueOf(drawer, 'Primary unit')).toBe('Yes');
    expect(valueOf(drawer, 'Unknown thing')).toBe('x');
    expect(valueOf(drawer, 'Added')).toBe('Hoa');
    expect(within(drawer).queryByText(/KD\.BL|u8|u9/u)).toBeNull();
  });

  it('lists a role edit per item, before → after', async () => {
    const drawer = await renderDetail({
      data: event(
        {
          details: {
            admin: [
              {
                resource: { type: 'settings', id: 'erp.permissionLog' },
                before: [],
                after: ['read'],
              },
            ],
            documents: [],
          },
        },
        { action: 'permission.roleUpdate', objectType: 'role' },
      ),
      meta: { refs },
    });
    expect(
      await within(drawer).findByText('Erp permission log', { selector: 'dt' }),
    ).toBeInTheDocument();
    expect(valueOf(drawer, 'Erp permission log')).toMatch(/\(empty\).*Read/u);
    expect(valueOf(drawer, 'Document types')).toBe('None');
  });

  it('makes keys readable', () => {
    expect(prettyKey('removedAssignments')).toBe('Removed assignments');
    expect(prettyKey('erp.permissionLog')).toBe('Erp permission log');
    expect(prettyKey('jobId')).toBe('Job id');
  });
});
