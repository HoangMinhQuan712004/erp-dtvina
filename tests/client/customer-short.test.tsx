// The customer form of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o/mau-khach-hang): the credit
// limit is a box of its own that writes the limit's row, its grey text is the limit the server says applies, and a tax code
// another customer has is said under the box.
import { apiClientToken } from '@nocobase/app-client';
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
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import type { CatalogConfig } from '../../client/pages/catalogs/config.js';
import { CustomerShortForm } from '../../client/pages/catalogs/customer-short.js';
import {
  createBody,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (name: string, type = 'string') => ({
  name,
  type,
  title: `testColumns.${name}`,
  common: false,
  filterable: false,
  searchable: false,
});

const description = (limitFields: readonly string[]): DocumentTypeDescription =>
  ({
    key: 'customer',
    kind: 'catalog',
    title: 'testColumns.customer',
    subsystem: 'sales',
    statuses: [],
    fields: [
      field('code'),
      field('name'),
      field('taxId'),
      field('customerGroup'),
    ],
    lines: [
      {
        key: 'creditLimits',
        title: 'testColumns.creditLimits',
        fields: limitFields.map((name) => field(name, 'decimal')),
      },
    ],
  }) as unknown as DocumentTypeDescription;

const copy = {
  ...enUS,
  testColumns: {
    code: 'code',
    name: 'name',
    taxId: 'taxId',
    customerGroup: 'customerGroup',
    customer: 'customer',
    creditLimit: 'creditLimit',
    creditLimits: 'creditLimits',
  },
};

const api = vi.fn(({ path, query }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { roles: [], pages: [], resources: [] } };
  if (path === 'sales/customers/creditDefault')
    return { data: { limit: query?.group === 'g' ? 50_000_000 : null } };
  if (path === 'sales/customers/taxMatches')
    return { data: [{ id: 'c1', name: 'Minh Long' }] };
  if (path.startsWith('documents/customer/options')) return { data: [] };
  if (path.startsWith('documents/customer/records'))
    return { data: { items: [] } };
  return { data: {} };
});

const drafts: { current?: CatalogDraft } = {};

function Customer({
  group = '',
  stored,
}: {
  readonly group?: string;
  readonly stored?: string;
}): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>({
    values: { name: 'Minh Long', taxId: '', customerGroup: group },
    lines: {
      creditLimits: stored
        ? [{ key: 'held', values: { creditLimit: stored } }]
        : [],
    },
  });
  useEffect(() => {
    drafts.current = draft;
  });
  return (
    <CustomerShortForm
      place={{ module: 'sales', key: 'customer', name: 'customer', path: '' }}
      config={
        {
          key: 'customer',
          form: [{ rows: ['code', 'name', 'taxId'] }],
        } as unknown as CatalogConfig
      }
      description={description(['creditLimit'])}
      draft={draft}
      onChange={setDraft}
      mode='create'
      idPrefix='k'
    />
  );
}

const show = (node: ReactElement) =>
  renderWithApp(<AuthenticationProvider>{node}</AuthenticationProvider>, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: copy },
    fetch: answerApi(api),
    services: (app) => {
      app.container.instance(authenticationClientToken, {
        getSession: async () => ({ data: null }),
      });
      app.container.singleton(
        authorizationClientToken,
        (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
      );
    },
  });

const box = (id: string): HTMLInputElement =>
  document.getElementById(id) as HTMLInputElement;

describe('the short customer form', () => {
  it('writes the credit limit as the row the full form writes, and takes it away when emptied', async () => {
    const user = userEvent.setup();
    await show(<Customer />);
    await waitFor(() =>
      expect(box('k-creditLimit').placeholder).toBe('No limit'),
    );
    await user.type(box('k-creditLimit'), '200000000');
    expect(box('k-creditLimit').value).toBe('200,000,000');
    expect(
      createBody(description(['creditLimit']), drafts.current!).lines,
    ).toEqual({ creditLimits: [{ values: { creditLimit: 200000000 } }] });
    await user.clear(box('k-creditLimit'));
    expect(drafts.current!.lines.creditLimits).toEqual([]);
  });

  it('names the group’s limit in the empty box, a stored zero counting as empty', async () => {
    await show(<Customer group='g' stored='0' />);
    await waitFor(() =>
      expect(box('k-creditLimit').placeholder).toBe('50,000,000'),
    );
    expect(box('k-creditLimit').value).toBe('');
  });

  it('says which customer already has the tax code', async () => {
    const user = userEvent.setup();
    await show(<Customer />);
    await user.type(box('k-taxId'), '0312345678');
    await screen.findByText('Already there: Minh Long', {}, { timeout: 3000 });
  });
});
