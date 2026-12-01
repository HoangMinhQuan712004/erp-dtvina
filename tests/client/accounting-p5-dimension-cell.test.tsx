// P5: the accounting dimension cell of a document screen (doc-screen/cells.tsx).
//   Picking a value writes it to the draft (the cell used to call a function that was declared after its early return, so the pick
//   threw "Cannot access 'put' before initialization" and nothing was kept; found on the fixed-asset card).
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { useScreenCells } from '../../client/pages/accounting/doc-screen/cells.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const description = {
  key: 'asset',
  kind: 'document',
  title: 'accounting.asset.title',
  subsystem: 'accounting',
  tone: 'green',
  statuses: [],
  fields: [
    {
      name: 'dimension1',
      type: 'string',
      title: 'accounting.asset.fields.dimension1',
      common: false,
      filterable: false,
      searchable: false,
    },
  ],
  lines: [],
} as unknown as DocumentTypeDescription;

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'accounting/dimensions')
    return {
      data: {
        enabled: true,
        dimensions: [
          {
            id: 'd1',
            fieldname: 'dimension1',
            label: 'Department',
            documentType: 'uom',
            active: true,
            defaults: null,
          },
        ],
      },
    };
  if (path === 'accounting/dimensions/dimension1/options')
    return {
      data: [{ id: 'u1', code: 'DVT1', name: 'Giờ', active: true }],
    };
  return new Response(null, { status: 404 });
});

function Cell({ after }: { readonly after?: (value: string) => void }): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>({
    values: { dimension1: '' },
    lines: {},
  } as unknown as CatalogDraft);
  const cells = useScreenCells({
    typeKey: 'asset',
    description,
    draft,
    onChange: setDraft,
    problems: {},
    idPrefix: 'a',
  });
  return (
    <>
      {cells.control('dimension1', { label: 'Department', after })}
      <output data-testid='value'>{draft.values.dimension1}</output>
    </>
  );
}

describe('the dimension cell', () => {
  it('keeps the value picked and tells the cell that follows it', async () => {
    const user = userEvent.setup();
    const after = vi.fn();
    await renderWithApp(<Cell after={after} />, {
      route: '/',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: authorizationServices,
    });
    await user.click(await screen.findByRole('combobox', { name: 'Department' }));
    await user.click(await screen.findByRole('option', { name: /Giờ/u }));
    await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('u1'));
    expect(after).toHaveBeenCalledWith('u1');
  });
});
