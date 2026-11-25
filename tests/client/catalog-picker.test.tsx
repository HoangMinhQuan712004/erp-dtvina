// The field that picks one record of a catalog (docs/design/catalogs.md, "Ô chọn danh mục"), against a faked options
// endpoint. No screen of this release uses it yet: the item and the price list will.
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
const api = vi.fn((call: ApiCall) => {
  if (call.path !== 'documents/item/options/uom')
    return new Response(null, { status: 404 });
  if (failing) return new Response(null, { status: 500 });
  return { data: [box] };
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

async function renderPicker() {
  const user = userEvent.setup();
  await renderWithApp(<Field />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
  });
  return user;
}

const field = () => screen.getByRole('combobox', { name: 'Unit' });

beforeEach(() => {
  failing = false;
  api.mockClear();
});

describe('CatalogPicker', () => {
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
    await user.click(await screen.findByRole('option', { name: /DVT-001/u }));
    expect(screen.getByTestId('value').textContent).toBe('u1');
    expect(field().textContent).toContain('DVT-001 Box');
    await user.click(
      screen.getByRole('button', {
        name: copy.clear.replace('{{noun}}', 'unit'),
      }),
    );
    expect(screen.getByTestId('value').textContent).toBe('');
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
    expect(
      await screen.findByRole('option', { name: /DVT-001/u }),
    ).toBeDefined();
  });
});
