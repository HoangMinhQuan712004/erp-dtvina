// "Bảng giá" and the box of a group, the two screens of a project of short forms (mau-bang-gia, mau-nhom): what is typed
// stays and is saved with what it replaces; a group shows where it will sit and says a name that is already there.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { GroupDialog } from '../../client/pages/catalogs/group-dialog/index.js';
import { PriceBoard } from '../../client/pages/catalogs/price-board/index.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const row = (
  item: string,
  name: string,
  uom: string,
  more: Record<string, unknown> = {},
) => ({
  item,
  code: item,
  name,
  groupName: 'Paint',
  uom,
  uomName: uom,
  stock: true,
  factor: 1,
  canBuy: true,
  canSell: true,
  buying: null,
  selling: null,
  stockBuying: null,
  stockSelling: null,
  lastRate: null,
  moreUnits: [],
  ...more,
});

const rows = [
  row('a', 'Blue paint', 'can', { selling: 1000, stockSelling: 1000 }),
  row('a', 'Blue paint', 'box', {
    stock: false,
    factor: 24,
    stockSelling: 1000,
  }),
];

const description: DocumentTypeDescription = {
  key: 'supplierGroup',
  kind: 'catalog',
  title: 'catalogs.types.supplierGroup',
  subsystem: 'purchasing',
  statuses: [],
  fields: [
    ['name', 'string'],
    ['parentSupplierGroup', 'catalog'],
    ['isGroup', 'boolean'],
  ].map(([name, type]) => ({
    name,
    type,
    title: `catalogs.fields.${name}`,
    common: false,
    required: name === 'name',
    filterable: false,
    searchable: false,
  })) as DocumentTypeDescription['fields'],
  lines: [],
};

const node = (id: string, name: string, parentId: string | null) => ({
  id,
  name,
  parentId,
  code: id,
  active: true,
  isGroup: parentId === null,
  hasChildren: parentId === null,
  number: null,
  values: {},
});

const sent: { path: string; json: unknown }[] = [];
const api = vi.fn(({ method, path, json, query }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (method === 'PATCH' && path === 'priceBoard') {
    sent.push({ path, json });
    return { data: { saved: 1 } };
  }
  if (path === 'priceBoard')
    return {
      data: {
        sides: { buying: 'edit', selling: 'edit' },
        lists: { buying: 'buy', selling: 'sell' },
        rows,
        total: rows.length,
        page: 1,
        pageSize: 50,
      },
    };
  if (path === 'documents/supplierGroup/tree/children')
    return {
      data: {
        items: query?.parent
          ? [node('s', 'Services', 'root')]
          : [node('root', 'All supplier groups', null)],
        hasMore: false,
      },
    };
  if (method === 'POST' && path === 'documents/supplierGroup/records') {
    sent.push({ path, json });
    return { data: { id: 'new', code: 'N' } };
  }
  return new Response(null, { status: 404 });
});

async function render(view: React.ReactElement) {
  const user = userEvent.setup();
  await renderWithApp(view, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });
  return user;
}

beforeEach(() => {
  sent.length = 0;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});

describe('the price table', () => {
  const box = (side: string, uom: string) =>
    screen.findByRole('textbox', {
      name: `${side} of Blue paint, unit ${uom}`,
    });

  it('shows the converted price faintly, saves what was typed with what it replaces', async () => {
    const user = await render(<PriceBoard tone='orange' />);
    const can = await box('Selling price', 'can');
    expect(can).toHaveValue('1,000');
    const other = await box('Selling price', 'box');
    expect(other).toHaveValue('');
    expect(other).toHaveAttribute('placeholder', '24,000');
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();

    await user.clear(can);
    await user.type(can, '1200');
    // The other unit follows the price being typed.
    expect(other).toHaveAttribute('placeholder', '28,800');
    expect(screen.getByText('1 price changed, not saved')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(other).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /^Save/u }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.json).toEqual({
      changes: [
        {
          item: 'a',
          uom: 'can',
          side: 'selling',
          price: 1200,
          expected: 1000,
        },
      ],
    });
  });

  it('keeps what was typed through a search and drops it on Escape', async () => {
    const user = await render(<PriceBoard tone='orange' />);
    const buying = await box('Buying price', 'can');
    await user.type(buying, '500');
    await user.type(screen.getByRole('searchbox'), 'blue');
    await waitFor(() =>
      expect(
        api.mock.calls.some(([call]) => call.query?.q === 'blue'),
      ).toBe(true),
    );
    expect(await box('Buying price', 'can')).toHaveValue('500');
    await user.keyboard('{Escape}');
    expect(await box('Buying price', 'can')).toHaveValue('');
    expect(sent).toHaveLength(0);
  });
});

describe('the box of a group', () => {
  const open = () =>
    render(
      <GroupDialog
        config={CATALOG_CONFIGS.supplierGroup}
        tone='blue'
        description={description}
        onClose={() => undefined}
      />,
    );

  it('puts the new group at its place, says a name already there and saves under the root', async () => {
    const user = await open();
    const name = await screen.findByRole('textbox', { name: /Name/u });
    const tree = await screen.findByRole('region', { name: 'Existing groups' });
    await within(tree).findByText('Services');

    await user.type(name, '  services ');
    expect(screen.getByText('This group already exists')).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Outside work');
    expect(
      screen.queryByText('This group already exists'),
    ).not.toBeInTheDocument();
    expect(
      within(tree)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['All supplier groups', 'Outside worknew group', 'Services']);

    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.json).toMatchObject({
      values: {
        name: 'Outside work',
        parentSupplierGroup: 'root',
        isGroup: false,
      },
    });
  });
});
