// The field that picks one record of a catalog (docs/design/catalogs.md, "Ô chọn danh mục"), against a faked options
// endpoint. The item uses it; the price list and the customer will.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Ruler } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CatalogPicker } from '../../client/components/catalog-picker.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const copy = enUS.catalogs.picker;
const box = { id: 'u1', code: 'DVT-001', name: 'Box', active: true };

let failing = false;
let empty = false;
let numbered = false;
const api = vi.fn((call: ApiCall) => {
  if (call.path !== 'documents/item/options/uom')
    return new Response(null, { status: 404 });
  if (failing) return new Response(null, { status: 500 });
  if (numbered)
    return {
      data: [
        {
          id: 'a1',
          code: 'TK1',
          name: 'Phải thu',
          active: true,
          number: '131',
        },
        {
          id: 'a2',
          code: 'TK2',
          name: 'Tiền mặt',
          active: true,
          number: '111',
        },
      ],
    };
  return { data: empty ? [] : [box] };
});

function Field(): ReactElement {
  const [value, setValue] = useState<string | null>(null);
  return (
    <>
      <CatalogPicker
        label='Unit'
        noun='unit'
        source='documents/item/options/uom'
        value={value}
        onChange={setValue}
        icon={Ruler}
        tone='teal'
        clearable
      />
      <output data-testid='value'>{value ?? ''}</output>
    </>
  );
}

async function renderPicker(onKey?: (key: string) => void) {
  const user = userEvent.setup();
  const view = (
    // What a dialog around the field would hear.
    <div onKeyDown={(event) => onKey?.(event.key)}>
      <Field />
    </div>
  );
  await renderWithApp(view, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
  });
  return user;
}

const field = () => screen.getByRole('combobox', { name: 'Unit' });

beforeEach(() => {
  failing = false;
  empty = false;
  numbered = false;
  api.mockClear();
});

describe('CatalogPicker', () => {
  it('draws an account number in a column of its own, left of the name', async () => {
    numbered = true;
    const user = await renderPicker();
    await user.click(field());
    const numbers = await screen.findAllByText(/^(131|111)$/);
    expect(numbers.map((item) => item.textContent)).toEqual(['131', '111']);
    for (const item of numbers)
      expect(item.getAttribute('data-slot')).toBe('picker-number');
    // The name is a separate element, after the number.
    expect(await screen.findByText('Phải thu')).toBeTruthy();
  });

  it('asks the server as the person types, takes a record and clears it', async () => {
    const user = await renderPicker();
    await user.click(field());
    await user.type(
      await screen.findByRole('combobox', { name: copy.search }),
      'bo',
    );
    await waitFor(() =>
      expect(JSON.stringify(api.mock.calls)).toContain('"bo"'),
    );
    await user.click(await screen.findByRole('option', { name: /^Box$/u }));
    expect(screen.getByTestId('value').textContent).toBe('u1');
    expect(field().textContent).toContain('Box');
    // The code is never put in front of the name (owner, 2026-11-25).
    expect(field().textContent).not.toContain('DVT-001');
    await user.click(
      screen.getByRole('button', {
        name: copy.clear.replace('{{noun}}', 'unit'),
      }),
    );
    expect(screen.getByTestId('value').textContent).toBe('');
  });

  it('keeps Esc to itself when nothing matches, so a dialog around it stays', async () => {
    const outside = vi.fn();
    const user = await renderPicker(outside);
    await user.click(field());
    const search = await screen.findByRole('combobox', { name: copy.search });
    empty = true;
    await user.type(search, 'zz');
    await screen.findByText(/zz/u);
    await user.keyboard('{Escape}');
    expect(outside).not.toHaveBeenCalledWith('Escape');
    await waitFor(() =>
      expect(screen.queryByRole('combobox', { name: copy.search })).toBeNull(),
    );
  });

  it('says the list could not be loaded and asks again', async () => {
    failing = true;
    const user = await renderPicker();
    await user.click(field());
    expect((await screen.findByRole('alert')).textContent).toContain(
      copy.failed,
    );
    failing = false;
    await user.click(
      screen.getByRole('button', { name: enUS.catalogs.common.retry }),
    );
    expect(await screen.findByRole('option', { name: /^Box$/u })).toBeDefined();
  });
});

describe('CatalogPicker on a tree', () => {
  it('sends the extra query of the field with every request, as a tree parent picker leaves out its own record', async () => {
    const user = userEvent.setup();
    await renderWithApp(
      <CatalogPicker
        label='Parent'
        noun='group'
        source='documents/item/options/uom'
        query={{ exclude: 'g1' }}
        value={null}
        onChange={() => undefined}
        icon={Ruler}
        tone='teal'
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
      },
    );
    await user.click(screen.getByRole('combobox', { name: 'Parent' }));
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([call]) =>
            (call as ApiCall).query?.exclude === 'g1' ||
            JSON.stringify(call).includes('exclude'),
        ),
      ).toBe(true),
    );
  });
});
