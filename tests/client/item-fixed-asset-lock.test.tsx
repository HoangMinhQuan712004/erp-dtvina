// Chạy thử qt-mold mục 12: "Là tài sản cố định" was locked for goods with no word of why. A fixed asset is not kept in stock
// (item.py), so the switch now says what to do: set the type to Service and pick an asset category.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { CatalogFields } from '../../client/pages/catalogs/fields.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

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

const item: DocumentTypeDescription = {
  key: 'item',
  kind: 'catalog',
  title: 'catalogs.types.item',
  subsystem: 'stock',
  statuses: [],
  fields: [
    field('name', 'string', { required: true }),
    field('itemType', 'choice', {
      required: true,
      default: 'goods',
      options: [
        { value: 'goods', title: 'catalogs.options.itemType.goods' },
        { value: 'service', title: 'catalogs.options.itemType.service' },
      ],
    }),
    field('isFixedAsset', 'boolean', { default: 'false' }),
  ],
  lines: [],
};

function Form({ start }: { readonly start: CatalogDraft }): ReactElement {
  const [draft, setDraft] = useState(start);
  return (
    <CatalogFields
      place={
        catalogModule('stock')
          .groups.flatMap((group) => group.places)
          .find((one) => one.key === 'item')!
      }
      config={CATALOG_CONFIGS.item!}
      description={item}
      draft={draft}
      onChange={setDraft}
      mode='edit'
      idPrefix='test'
    />
  );
}

async function show(type: 'goods' | 'service') {
  const start = draftOf(item);
  await renderWithApp(
    <RouteTreeProvider routes={[]}>
      <Form start={{ ...start, values: { ...start.values, itemType: type } }} />
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
      services: authorizationServices,
    },
  );
}

describe('the "fixed asset" switch of an item', () => {
  it('is locked for goods and says why', async () => {
    await show('goods');
    expect(screen.getByRole('switch', { name: /fixed asset/iu })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(
      screen.getByText(enUS.catalogs.hints.itemFixedAssetLocked),
    ).toBeVisible();
  });

  it('is open for a service, with no such line', async () => {
    await show('service');
    expect(
      screen.getByRole('switch', { name: /fixed asset/iu }),
    ).not.toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.queryByText(enUS.catalogs.hints.itemFixedAssetLocked),
    ).not.toBeInTheDocument();
  });
});
