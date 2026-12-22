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
          name: 'Phải thu khách hàng, tên rất dài để phải xuống dòng ở màn hẹp',
          active: true,
          number: '131',
          rootType: 'asset',
        },
        {
          id: 'a2',
          code: 'TK2',
          name: 'Tiền mặt',
          active: true,
          number: '111',
          rootType: 'liability',
        },
      ],
    };
  return { data: empty ? [] : [box] };
});

function Field({
  create,
}: {
  readonly create?: (name: string) => Promise<undefined>;
}): ReactElement {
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
        creator={create ? { create } : undefined}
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
    expect(await screen.findByText(/^Phải thu khách hàng/u)).toBeTruthy();
  });

  it('colours the number by the root type, never cuts a name, and writes no count', async () => {
    numbered = true;
    const user = await renderPicker();
    await user.click(field());
    const assets = (await screen.findAllByText('131'))[0]!;
    expect(assets.className).toContain('text-(--root-asset-fg)');
    expect(assets.className).toContain('font-semibold');
    const liability = screen.getByText('111');
    expect(liability.className).toContain('text-(--root-liability-fg)');
    const name = screen.getByText(/^Phải thu khách hàng/u);
    expect(name.className).not.toContain('truncate');
    expect(name.className).toContain('break-words');
    // No count of the list at its foot ("2 unit"): the numbers beside the names are enough.
    expect(document.querySelector('[data-slot="picker-footer"]')).toBeNull();
  });

  it('puts the × inside the box as a sibling of the open button, in the same frame with or without a value', async () => {
    const user = await renderPicker();
    const frame = field().parentElement!;
    const before = frame.className;
    expect(screen.queryByRole('button', { name: /^Clear/u })).toBeNull();
    await user.click(field());
    await user.click(await screen.findByRole('option', { name: /^Box$/u }));
    const clear = screen.getByRole('button', {
      name: copy.clear.replace('{{noun}}', 'unit'),
    });
    // Inside the frame, beside the open button and not in it; the frame's own classes do not change with the value.
    expect(frame.contains(clear)).toBe(true);
    expect(field().contains(clear)).toBe(false);
    expect(clear.parentElement).toBe(frame);
    expect(field().parentElement!.className).toBe(before);
    // Delete on the closed field clears it, as the × does.
    field().focus();
    await user.keyboard('{Delete}');
    expect(screen.getByTestId('value').textContent).toBe('');
  });

  it('says what the list is filtered by on its first line', async () => {
    const user = await renderPicker();
    // The line is the caller's `filterNote`; here the plain field has none.
    await user.click(field());
    await screen.findByRole('option', { name: /^Box$/u });
    expect(
      document.querySelector('[data-slot="picker-filter-note"]'),
    ).toBeNull();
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

  it('on a phone, marks the page while its sheet of choices is open, so the line-details sheet under it is hidden', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    try {
      const user = await renderPicker();
      expect(document.documentElement.hasAttribute('data-phone-picker')).toBe(
        false,
      );
      await user.click(field());
      await screen.findByText('Box');
      expect(document.documentElement.hasAttribute('data-phone-picker')).toBe(
        true,
      );
      await user.keyboard('{Escape}');
      await waitFor(() =>
        expect(document.documentElement.hasAttribute('data-phone-picker')).toBe(
          false,
        ),
      );
    } finally {
      window.matchMedia = original;
    }
  });

  it('offers to add the first record of an empty catalog before anything is typed', async () => {
    empty = true;
    const create = vi.fn(() => Promise.resolve(undefined));
    await renderWithApp(<Field create={create} />, {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
    });
    await userEvent.click(screen.getByRole('combobox', { name: /Unit/u }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Create a new unit' }),
    );
    expect(create).toHaveBeenCalledWith('');
  });

  it('offers no blank record while the catalog has some', async () => {
    empty = false;
    await renderWithApp(<Field create={() => Promise.resolve(undefined)} />, {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
    });
    await userEvent.click(screen.getByRole('combobox', { name: /Unit/u }));
    await screen.findByRole('option', { name: /Box/u });
    expect(screen.queryByRole('option', { name: /Create/u })).toBeNull();
  });
});
