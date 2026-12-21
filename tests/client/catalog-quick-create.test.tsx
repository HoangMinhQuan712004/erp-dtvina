// Making the record from inside the picker (docs/design/catalogs.md, "Tạo ngay từ ô chọn"): the last row of the list,
// shown by permission and by name; a name-only catalog is made at once, the item opens its Add dialog over the form.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Shapes } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { LinkPicker } from '../../client/pages/catalogs/link-picker.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const copy = enUS.catalogs.picker;
const field = (
  name: string,
  type: DescribedField['type'],
  extra: Partial<DescribedField> = {},
): DescribedField => ({
  name,
  type,
  title: `catalogs.fields.${name}`,
  common: false,
  required: false,
  filterable: false,
  searchable: false,
  ...extra,
});
const code: DescribedField = field('code', 'string', {
  common: true,
  title: 'documents.columns.code',
});
const describe_ = (
  key: string,
  fields: DescribedField[],
): DocumentTypeDescription => ({
  key,
  kind: 'catalog',
  title: `catalogs.types.${key}`,
  subsystem: 'stock',
  statuses: [],
  fields: [code, field('name', 'string', { required: true }), ...fields],
  lines: [],
});
const itemGroup = describe_('itemGroup', []);
const item = describe_('item', [
  field('itemType', 'choice', {
    required: true,
    default: 'goods',
    options: [{ value: 'goods', title: 'catalogs.options.itemType.goods' }],
  }),
  field('itemGroup', 'catalog', { required: true, catalog: 'itemGroup' }),
  field('uom', 'catalog', { required: true, catalog: 'uom' }),
  field('description', 'text'),
]);

const group = { id: 'g1', code: 'NH-1', name: 'Pro tools', active: true };
const unit = { id: 'u1', code: 'DVT-1', name: 'Box', active: true };

let actions: string[];
let refuse: boolean;
const posts: { path: string; json: unknown }[] = [];
const keys: (string | null)[] = [];
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase();
const api = vi.fn(({ method, path, json, query }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: false, permissions: [] } };
  if (path === 'documents')
    return {
      data: ['itemGroup', 'item', 'uom'].map((key) => ({ key, actions })),
    };
  if (path === 'documents/itemGroup') return { data: itemGroup };
  if (path === 'documents/item') return { data: item };
  if (method === 'POST') {
    posts.push({ path, json });
    if (refuse)
      return new Response(
        JSON.stringify({ error: { reason: 'ACTION_DENIED' } }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      );
    return {
      data:
        path === 'documents/item/records'
          ? { id: 'i9', code: 'MH-9' }
          : { id: 'g2', code: 'NH-2' },
    };
  }
  if (path === 'documents/item/options/itemGroup') {
    const typed = fold(String(query?.search ?? ''));
    return { data: fold(group.name).includes(typed) ? [group] : [] };
  }
  if (path === 'documents/item/options/uom') return { data: [unit] };
  if (path === 'documents/priceList/options/items.item') return { data: [] };
  return new Response(null, { status: 404 });
});

function Form(): ReactElement {
  const [value, setValue] = useState<string | null>(null);
  const [note, setNote] = useState('');
  return (
    <div>
      <input
        aria-label='Note'
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <LinkPicker
        target='itemGroup'
        label='Group'
        noun='item group'
        source='documents/item/options/itemGroup'
        value={value}
        onChange={setValue}
        icon={Shapes}
        tone='teal'
      />
      <output data-testid='value'>{value ?? ''}</output>
    </div>
  );
}

function ItemForm(): ReactElement {
  const [value, setValue] = useState<string | null>(null);
  const [note, setNote] = useState('');
  return (
    <div>
      <input
        aria-label='Note'
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <LinkPicker
        target='item'
        label='Product'
        noun='item'
        source='documents/priceList/options/items.item'
        value={value}
        onChange={setValue}
        icon={Shapes}
        tone='teal'
      />
      <output data-testid='value'>{value ?? ''}</output>
    </div>
  );
}

async function renderForm(view: ReactElement = <Form />) {
  const user = userEvent.setup();
  const answer = answerApi(api);
  await renderWithApp(view, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: (request: Request) => {
      if (request.method === 'POST')
        keys.push(request.headers.get('Idempotency-Key'));
      return answer(request);
    },
    services: authorizationServices,
  });
  return user;
}

const field_ = (name: string) => screen.getByRole('combobox', { name });
const search = () => screen.findByRole('combobox', { name: copy.search });

// The picker loads the Add dialog on demand. Transforming that module for the first time takes longer than a `findBy`
// waits, so it is loaded once before the tests.
beforeAll(async () => {
  await import('../../client/pages/catalogs/quick-create.js');
}, 60_000);

beforeEach(() => {
  actions = ['view', 'create'];
  refuse = false;
  posts.length = 0;
  keys.length = 0;
  api.mockClear();
});

describe('the creating row of a catalog picker', () => {
  it('offers the typed text as its last row, and nothing to create while nothing is typed', async () => {
    const user = await renderForm();
    await user.click(field_('Group'));
    await screen.findByRole('option', { name: /Pro tools/u });
    expect(
      screen.queryByRole('option', { name: /Create item group/u }),
    ).toBeNull();
    await user.type(await search(), 'pro');
    const row = await screen.findByRole('option', {
      name: 'Create item group “pro”',
    });
    const options = screen.getAllByRole('option');
    expect(options[options.length - 1]).toBe(row);
  });

  it('is absent without the right to add', async () => {
    actions = ['view'];
    const user = await renderForm();
    await user.click(field_('Group'));
    await user.type(await search(), 'pro');
    await screen.findByRole('option', { name: /Pro tools/u });
    expect(
      screen.queryByRole('option', { name: /Create item group/u }),
    ).toBeNull();
  });

  it('is absent when the typed name is one already in the list, without caring for case or accents', async () => {
    const user = await renderForm();
    await user.click(field_('Group'));
    await user.type(await search(), 'PRÓ TOOLS');
    await screen.findByRole('option', { name: /Pro tools/u });
    expect(
      screen.queryByRole('option', { name: /Create item group/u }),
    ).toBeNull();
  });

  it('makes a name-only record at once under an operation key and chooses it', async () => {
    const user = await renderForm();
    await user.type(screen.getByLabelText('Note'), 'kept');
    await user.click(field_('Group'));
    await user.type(await search(), 'Zinc');
    await user.click(
      await screen.findByRole('option', { name: 'Create item group “Zinc”' }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('value').textContent).toBe('g2'),
    );
    expect(posts).toEqual([
      {
        path: 'documents/itemGroup/records',
        json: expect.objectContaining({
          values: expect.objectContaining({ name: 'Zinc' }),
        }),
      },
    ]);
    expect(keys[0]).toBeTruthy();
    expect(field_('Group').textContent).toContain('Zinc');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('Note')).toHaveValue('kept');
  });

  it('is reached with the arrows and Enter', async () => {
    const user = await renderForm();
    await user.click(field_('Group'));
    await user.type(await search(), 'pro');
    await screen.findByRole('option', { name: 'Create item group “pro”' });
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(posts).toHaveLength(1));
    await waitFor(() =>
      expect(screen.getByTestId('value').textContent).toBe('g2'),
    );
  });

  it('shows the server’s refusal in the list and keeps the typed text', async () => {
    refuse = true;
    const user = await renderForm();
    await user.click(field_('Group'));
    await user.type(await search(), 'Zinc');
    await user.click(
      await screen.findByRole('option', { name: 'Create item group “Zinc”' }),
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent?.length).toBeGreaterThan(0);
    expect(await search()).toHaveValue('Zinc');
    expect(screen.getByTestId('value').textContent).toBe('');
  });
});

describe('a catalog with more required fields', () => {
  it('opens its Add dialog over the form with the name filled in, and chooses the saved record', async () => {
    const user = await renderForm(<ItemForm />);
    await user.type(screen.getByLabelText('Note'), 'kept');
    await user.click(field_('Product'));
    await user.type(await search(), 'Drill');
    await user.click(
      await screen.findByRole('option', { name: 'Create item “Drill”' }),
    );
    const dialog = await screen.findByRole('dialog', { name: /Drill/u });
    expect(posts).toHaveLength(0);
    expect(within(dialog).getByLabelText(/^Name/u)).toHaveValue('Drill');
    // The form below keeps what was typed while the dialog is open.
    expect(screen.getByLabelText('Note')).toHaveValue('kept');

    // Saving without the required group is refused before asking the server.
    await user.click(
      within(dialog).getByRole('button', { name: enUS.catalogs.item.new }),
    );
    expect(posts).toHaveLength(0);

    await user.click(
      within(dialog).getByRole('combobox', { name: /^Item group/u }),
    );
    await user.click(await screen.findByRole('option', { name: /Pro tools/u }));
    await user.click(within(dialog).getByRole('combobox', { name: /^Unit/u }));
    await user.click(await screen.findByRole('option', { name: /Box/u }));
    await user.click(
      within(dialog).getByRole('button', { name: enUS.catalogs.item.new }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('value').textContent).toBe('i9'),
    );
    expect(posts[0]).toMatchObject({
      path: 'documents/item/records',
      json: {
        values: { name: 'Drill', itemGroup: 'g1', uom: 'u1' },
      },
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(field_('Product').textContent).toContain('Drill');
    expect(screen.getByLabelText('Note')).toHaveValue('kept');
  });

  it('asks only what the item needs, and shows the whole form on "Fill in everything"', async () => {
    const user = await renderForm(<ItemForm />);
    await user.click(field_('Product'));
    await user.type(await search(), 'Drill');
    await user.click(
      await screen.findByRole('option', { name: 'Create item “Drill”' }),
    );
    const dialog = await screen.findByRole('dialog', { name: /Drill/u });
    expect(within(dialog).getByLabelText(/^Name/u)).toBeInTheDocument();
    expect(
      within(dialog).getByRole('combobox', { name: /^Item group/u }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Description/u)).toBeNull();
    await user.click(
      within(dialog).getByRole('button', {
        name: enUS.catalogForm.quickMore,
      }),
    );
    expect(within(dialog).getByLabelText(/^Description/u)).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', {
        name: enUS.catalogForm.quickMore,
      }),
    ).toBeNull();
  });

  it('returns to the form untouched when the dialog is cancelled', async () => {
    const user = await renderForm(<ItemForm />);
    await user.type(screen.getByLabelText('Note'), 'kept');
    await user.click(field_('Product'));
    await user.type(await search(), 'Drill');
    await user.click(
      await screen.findByRole('option', { name: 'Create item “Drill”' }),
    );
    const dialog = await screen.findByRole('dialog', { name: /Drill/u });
    await user.click(within(dialog).getByRole('button', { name: /^Cancel$/u }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts).toHaveLength(0);
    expect(screen.getByTestId('value').textContent).toBe('');
    expect(screen.getByLabelText('Note')).toHaveValue('kept');
  });
});
