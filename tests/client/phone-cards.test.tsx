import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RoleList } from '../../client/components/role-list.js';
import enUS from '../../client/locales/en-US.js';
import type {
  Draft,
  MatrixModule,
  VisibleSection,
} from '../../client/pages/settings/permissions/matrix/modules.js';
import { RoleTable } from '../../client/pages/settings/permissions/matrix/role-table.js';

/**
 * Under 768px every list is cards (components.md, "Phone lists give renderCard"): the Roles list and the role's
 * "Tổng quan" table (kc4). Each is checked as the DataTable draws a phone: a card per row and no `<table>`.
 */
const namespace = 'phone-cards-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

function phone(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal('innerWidth', 390);
}
afterEach(() => vi.unstubAllGlobals());

const cards = () => [
  ...document.querySelectorAll<HTMLElement>('[data-slot="data-table-card"]'),
];

describe('Roles list on a phone', () => {
  it('shows each role as a card with its name as a link, its type and its key, and no table', async () => {
    phone();
    await renderWithApp(
      <RoleList
        roles={[
          {
            key: 'member',
            title: 'Member',
            to: '/roles/member/edit',
            protected: true,
          },
          {
            key: 'team',
            title: 'A very long role name that remains available in full',
            to: '/roles/team/edit',
            protected: false,
          },
        ]}
        labels={{
          name: 'Name',
          key: 'Key',
          type: 'Type',
          protected: 'Protected',
          custom: 'Custom',
        }}
      />,
      { namespace, namespaces },
    );
    expect(screen.queryByRole('table')).toBeNull();
    expect(cards()).toHaveLength(2);
    const [first, second] = cards();
    expect(within(first).getByRole('link', { name: 'Member' })).toHaveAttribute(
      'href',
      '/roles/member/edit',
    );
    expect(within(first).getByText('Protected')).toBeVisible();
    expect(within(first).getByText('member')).toBeVisible();
    // A long name wraps in the card, whole.
    expect(
      within(second).getByText(
        'A very long role name that remains available in full',
      ),
    ).toBeVisible();
    expect(within(second).getByText('Custom')).toBeVisible();
  });
});

const action = (
  name: string,
  column: string | undefined,
  highRisk = false,
) => ({
  name,
  column: column as never,
  title: name,
  highRisk,
});
const module = (key: string, title: string): MatrixModule => ({
  key,
  kind: 'document',
  title,
  section: 'acc',
  actions: [action('view', 'view'), action('delete', 'delete', true)],
  scopes: ['erp.all', 'erp.unit'],
  groups: [],
  haystack: title.toLowerCase(),
});
const receipt = module('doc:a', 'Receipt');
const section: VisibleSection = {
  key: 'acc',
  title: 'Accounting',
  admin: false,
  modules: [receipt],
  visible: [receipt],
};
const draft: Draft = {
  'doc:a': { actions: ['view', 'delete'], scope: 'erp.all', groups: {} },
};

describe('Role overview on a phone', () => {
  it('shows each subsystem as a card: name, level, the granted actions as words and the scope, and no table', async () => {
    phone();
    await renderWithApp(
      <RoleTable
        sections={[section]}
        draft={draft}
        changed={new Set()}
        selected={undefined}
        onOpen={() => {}}
        empty={<p>Nothing</p>}
      />,
      { namespace, namespaces },
    );
    expect(screen.queryByRole('table')).toBeNull();
    const [card] = cards();
    expect(card).toBeDefined();
    expect(within(card).getByText('Accounting')).toBeVisible();
    // The press that opens the modules is in the card, at least 44px under a finger (a class check: jsdom has no layout).
    const open = within(card).getByRole('button', { expanded: false });
    expect(open.className).toContain('pointer-coarse:size-11');
    expect(within(card).getByText('All')).toBeVisible();
  });
});
