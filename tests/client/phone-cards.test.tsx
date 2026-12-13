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
import { Overview } from '../../client/pages/settings/permissions/matrix/overview.js';

/**
 * Under 768px every list is cards (components.md, "Phone lists give renderCard"): the Roles list is checked as the
 * DataTable draws a phone: a card per row and no `<table>`. The role's "Tổng quan" is one card per subsystem on every
 * width (owner 2026-12-13: no table beside blocks), with lines at least 44px tall under a finger.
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
  it('shows each subsystem as a card with a line per module that is big enough to press, and no table', async () => {
    phone();
    await renderWithApp(
      <Overview
        sections={[section]}
        draft={draft}
        changed={new Set()}
        editing
        selected={undefined}
        riskMode={false}
        onOpen={() => {}}
      />,
      { namespace, namespaces },
    );
    expect(screen.queryByRole('table')).toBeNull();
    const card = screen.getByRole('region', { name: 'Accounting' });
    const line = within(card).getByRole('button', { name: /Receipt/u });
    // A class check: jsdom has no layout.
    expect(line.className).toContain('pointer-coarse:min-h-11');
  });
});
