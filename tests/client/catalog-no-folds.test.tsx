// Wave 6a, record-layout.md rule 24: a catalog's form has no folded card. A titled group is a small heading over its fields,
// always open, in the form and in the read view; a group with nothing to read is not drawn (rule 18).
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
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

const customer: DocumentTypeDescription = {
  key: 'customer',
  kind: 'catalog',
  title: 'catalogs.types.customer',
  subsystem: 'sales',
  statuses: [],
  fields: [
    field('code', 'string', { common: true, title: 'documents.columns.code' }),
    field('name', 'string', { required: true }),
    field('onHold', 'boolean', { default: 'false' }),
    field('isFrozen', 'boolean', { default: 'false' }),
    field('phone', 'string', { maxLength: 32 }),
    field('email', 'string'),
    field('address', 'text', { maxLength: 1000 }),
  ],
  lines: [],
};

async function draw(values: Record<string, string>, editing: boolean) {
  const start: CatalogDraft = draftOf(customer, undefined, values);
  await renderWithApp(
    <RouteTreeProvider routes={[]}>
      <CatalogFields
        place={catalogModule('sales')
          .groups.flatMap((group) => group.places)
          .find((item) => item.key === 'customer')!}
        config={CATALOG_CONFIGS.customer!}
        description={customer}
        draft={start}
        onChange={editing ? () => undefined : undefined}
        mode='edit'
        idPrefix='folds'
      />
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
      services: authorizationServices,
    },
  );
}

const foldedCards = () =>
  document.querySelectorAll(
    '[data-slot="doc-fold"],[data-slot="collapsible"],[data-slot="collapsible-trigger"]',
  );

describe('a catalog form has no folded card', () => {
  it('draws every titled group open in the form, with its fields', async () => {
    await draw({ name: 'An Phát' }, true);
    expect(foldedCards()).toHaveLength(0);
    const sections = document.querySelectorAll('[data-slot="catalog-section"]');
    expect(sections.length).toBeGreaterThan(0);
    // The phone box sits in an open group and can be typed in at once.
    expect(screen.getByLabelText(enUS.catalogs.fields.phone)).toBeVisible();
  });

  it('reads a group that has something and leaves out one that has nothing', async () => {
    await draw({ name: 'An Phát', phone: '0901 234 567' }, false);
    expect(foldedCards()).toHaveLength(0);
    expect(screen.getByText('0901 234 567')).toBeVisible();
    // The head reads the name as the title: the body does not print it again (rule 17).
    expect(screen.queryByText('An Phát')).toBeNull();
    // The "hold" group holds no value: not drawn at all.
    expect(
      screen.queryByRole('heading', { name: /on hold|hold/iu }),
    ).toBeNull();
  });
});
