/**
 * Switched-off parts in the client (.agents/rules/features.md, "Phần client"): routes leave the tree, hidden fields
 * leave the form and the body, and the screen "Phân hệ và tính năng" asks before it switches.
 */
import { apiClientToken } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  defineAppRuntime,
  resolveAppRuntime,
} from '@nocobase/app-client/runtime';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { hiddenOf } from '../../client/lib/features.js';
import { visibleDescription } from '../../client/lib/visible-type.js';
import enUS from '../../client/locales/en-US.js';
import { createBody, draftOf } from '../../client/pages/catalogs/form-model.js';
import { palettePages } from '../../client/components/command-palette-model.js';
import FeaturesPage from '../../client/pages/settings/features/page.js';
import { openRoutes } from '../../client/routing/feature-routes.js';
import { createApplicationRoutes } from '../../client/routes.js';
import appRuntime from '../../client/runtime.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { closedBy } from '../../server/features/closed.js';
import type { FeatureKey } from '../../server/features/manifest.js';

const runtime = await resolveAppRuntime(
  defineAppRuntime({
    ...appRuntime,
    routes: () =>
      createApplicationRoutes({
        notificationTemplates: { invitationConfigured: true },
      }),
  }),
);

describe('routes of parts switched off', () => {
  const tree = runtime.routes;
  const find = (
    nodes: readonly AppClientRegisteredRoute[],
    name: string,
  ): AppClientRegisteredRoute | undefined => {
    for (const node of nodes) {
      if (node.name === name) return node;
      const inner = find(node.children ?? [], name);
      if (inner) return inner;
    }
    return undefined;
  };

  it('are the same tree while nothing is off', () => {
    expect(openRoutes(tree, [])).toBe(tree);
  });

  it('leave with their subsystem, while the company and Kho settings stay under another permission', () => {
    const open = openRoutes(tree, ['accounting']);
    expect(find(open, 'accountingClosing')).toBeUndefined();
    expect(find(open, 'stockComparison')).toBeUndefined();
    expect(find(open, 'stockEntries')).toBeDefined();
    expect(find(open, 'settingsFeatures')).toBeDefined();
    expect(find(open, 'accountingCompany')?.authz).toMatchObject({
      resource: { id: 'erp.systemSettings' },
    });
    expect(find(open, 'generalStockSettings')?.authz).toMatchObject({
      resource: { id: 'stock.settings' },
    });
  });

  it('offer no page of a subsystem off in Ctrl+K, its redirecting home included', () => {
    const pages = palettePages(
      openRoutes(tree, ['accounting']),
      new Set(),
      (title) => title,
    );
    expect(pages.map((page) => page.path)).not.toContain('/accounting');
    expect(pages.map((page) => page.path)).toContain('/stock/entries');
  });

  it('drop the item group catalog with Nhóm hàng', () => {
    expect(find(tree, 'stockItemGroups')).toBeDefined();
    expect(
      find(openRoutes(tree, ['itemGroup']), 'stockItemGroups'),
    ).toBeUndefined();
  });
});

describe('fields of parts switched off', () => {
  const answer = (disabled: FeatureKey[]) => {
    const closed = closedBy(disabled);
    return {
      disabled,
      hiddenFields: closed.hiddenFields,
      hiddenSettings: closed.hiddenSettings,
    };
  };
  const field = (name: string) => ({
    name,
    type: 'string' as const,
    title: name,
  });
  const description = {
    key: 'item',
    kind: 'catalog',
    title: 'item',
    subsystem: 'stock',
    statuses: [],
    fields: [field('name'), field('itemGroup'), field('isFixedAsset')],
    lines: [],
  } as unknown as DocumentTypeDescription;

  it('are neither described nor sent', () => {
    const shown = visibleDescription(
      description,
      hiddenOf(answer(['itemGroup']), 'item'),
    );
    expect(shown.fields.map((item) => item.name)).toEqual([
      'name',
      'isFixedAsset',
    ]);
    const record = { id: 'i1', name: 'Drill', itemGroup: 'g1' };
    const body = createBody(shown, draftOf(shown, record as never));
    expect(body.values).not.toHaveProperty('itemGroup');
    expect(body.values).toMatchObject({ name: 'Drill' });
  });

  it('leave the description as it is while nothing is off', () => {
    expect(visibleDescription(description, hiddenOf(answer([]), 'item'))).toBe(
      description,
    );
  });
});

const item = (key: FeatureKey, extra: Record<string, unknown> = {}) => ({
  key,
  kind: key === 'itemGroup' ? 'item' : 'subsystem',
  parent: key === 'itemGroup' ? 'stock' : null,
  needs: ['purchasing', 'sales', 'fixedAssets'].includes(key)
    ? ['accounting']
    : [],
  enabled: true,
  lockedByCeiling: false,
  offBecause: null,
  alsoTurnsOff:
    key === 'accounting' ? ['purchasing', 'sales', 'fixedAssets'] : [],
  blockers: [],
  turnsBackOnWith: [],
  documents: { count: 3, lastAt: null },
  itemGroups: null,
  stockVouchersPosted: null,
  ...extra,
});
const KEYS: FeatureKey[] = [
  'accounting',
  'purchasing',
  'sales',
  'stock',
  'fixedAssets',
  'itemGroup',
];

let view: { version: number; items: ReturnType<typeof item>[] };
let refusal: string | undefined;
const sent: unknown[] = [];
const api = vi.fn(({ method, path, json }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'features/settings') {
    if (method === 'PUT') {
      sent.push(json);
      if (refusal)
        return new Response(
          JSON.stringify({ error: { code: 409, reason: refusal } }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        );
    }
    return { data: view };
  }
  return { data: [] };
});

const renderScreen = () =>
  renderWithApp(
    <AuthenticationProvider>
      <Routes>
        <Route path='/settings/features' element={<FeaturesPage />} />
      </Routes>
    </AuthenticationProvider>,
    {
      route: '/settings/features',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: { ...enUS } },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        });
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );

const card = (name: string) => screen.findByRole('region', { name });

describe('Phân hệ và tính năng', () => {
  beforeEach(() => {
    api.mockClear();
    sent.length = 0;
    refusal = undefined;
    view = { version: 4, items: KEYS.map((key) => item(key)) };
  });

  it('says what goes with Kế toán before it switches it off', async () => {
    const user = userEvent.setup();
    await renderScreen();
    await user.click(
      within(await card('Accounting')).getByRole('switch', {
        name: 'Accounting',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(sent).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', { name: 'Switch off 4 modules' }),
    );
    await waitFor(() =>
      expect(sent).toEqual([{ version: 4, disabled: ['accounting'] }]),
    );
  });

  it('lists what blocks and saves nothing', async () => {
    view.items[0] = item('accounting', {
      blockers: [{ code: 'FROZEN_DATE', date: '2026-10-31' }],
    });
    const user = userEvent.setup();
    await renderScreen();
    await user.click(
      within(await card('Accounting')).getByRole('switch', {
        name: 'Accounting',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('The books are frozen up to 31/10/2026');
    expect(
      within(dialog).queryByRole('button', { name: /Switch off/u }),
    ).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('switches Kế toán back on with what the person keeps ticked', async () => {
    view.items = view.items.map((held) =>
      held.key === 'accounting'
        ? item('accounting', {
            enabled: false,
            offBecause: 'toggle',
            turnsBackOnWith: ['purchasing', 'sales'],
          })
        : held.key === 'purchasing' || held.key === 'sales'
          ? item(held.key, { enabled: false, offBecause: 'requirement' })
          : held,
    );
    const user = userEvent.setup();
    await renderScreen();
    await user.click(
      within(await card('Accounting')).getByRole('switch', {
        name: 'Accounting',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getAllByRole('checkbox')[1]!);
    await user.click(
      within(dialog).getByRole('button', { name: 'Switch on 2 modules' }),
    );
    await waitFor(() =>
      expect(sent).toEqual([
        { version: 4, disabled: [], alsoEnable: ['purchasing'] },
      ]),
    );
  });

  it('asks to reload when someone else saved meanwhile (409)', async () => {
    refusal = 'FEATURES_STALE';
    const user = userEvent.setup();
    await renderScreen();
    await user.click(
      within(await card('Stock')).getByRole('switch', { name: 'Stock' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Switch off Stock' }),
    );
    expect(
      await within(dialog).findByRole('button', { name: 'Reload' }),
    ).toBeVisible();
    expect(dialog).toHaveTextContent('Someone else just changed this screen');
  });
});
