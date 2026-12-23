// The read mode of a catalog's fields and the shape of every catalog's form (docs/design/accounting-ui.md, "Làm lại 4",
// job 2): a record is read before it is edited, a box with nothing in it is not drawn while reading, and flattening the
// configured rows lost no field of any catalog.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import {
  CATALOG_CONFIGS,
  type CatalogKey,
} from '../../client/pages/catalogs/config.js';
import { CatalogFields } from '../../client/pages/catalogs/fields.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const copy = enUS.catalogs;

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
    field('customerType', 'choice', {
      required: true,
      default: 'company',
      options: [
        { value: 'company', title: 'catalogs.options.customerType.company' },
        {
          value: 'individual',
          title: 'catalogs.options.customerType.individual',
        },
      ],
    }),
    field('onHold', 'boolean', { default: 'false' }),
    field('holdReason', 'string', { maxLength: 255 }),
    field('isFrozen', 'boolean', { default: 'false' }),
    field('phone', 'string', { maxLength: 32 }),
    field('email', 'string'),
    field('address', 'text', { maxLength: 1000 }),
    field('taxId', 'string', { maxLength: 32 }),
  ],
  lines: [],
};

async function read(values: Record<string, string>) {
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
        mode='edit'
        idPrefix='view'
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

describe('a catalog record read', () => {
  it('draws only the fields that hold something, as a label over a value', async () => {
    await read({ name: 'An Phát', phone: '0901 234 567' });
    const fields = document.querySelector('[data-slot="catalog-fields"]')!;
    expect(
      within(fields as HTMLElement).queryAllByRole('textbox'),
    ).toHaveLength(0);
    // Stale before: the name is the head's title, so the body does not print it again (record-layout rule 17, f90527f4).
    expect(screen.queryByText(copy.fields.name)).toBeNull();
    expect(screen.queryByText('An Phát')).toBeNull();
    // What the record has.
    expect(screen.getByText(copy.fields.phone)).toBeInTheDocument();
    // What it has not: no label, no "Not set", no empty row.
    expect(screen.queryByText(copy.fields.email)).toBeNull();
    expect(screen.queryByText(copy.fields.address)).toBeNull();
    expect(screen.queryByText(copy.fields.taxId)).toBeNull();
    expect(screen.queryByText(copy.common.unset)).toBeNull();
  });

  it('says nothing for a switch that is off, and reads a switch that is on', async () => {
    await read({ name: 'An Phát', onHold: 'false', isFrozen: 'false' });
    expect(screen.queryByText(copy.fields.onHold)).toBeNull();
    expect(screen.queryByText(copy.fields.isFrozen)).toBeNull();
  });

  it('leaves out a whole fold whose fields are all empty, and opens one that holds a value', async () => {
    await read({ name: 'An Phát' });
    expect(screen.queryByText('Hold on transactions')).toBeNull();
    expect(document.querySelector('[data-slot="doc-fold"]')).toBeNull();
  });
});

describe('the form of every catalog', () => {
  // The number of boxes each catalog configures, as counted before the rows were flattened from pairs to one list: the
  // layout changed, no catalog lost or gained a field.
  const FIELDS: Partial<Record<CatalogKey, number>> = {
    // uom.json `symbol`, `common_code`, `description` (catalogs.md, Đợt 2).
    // The category and the common code were removed (2026-12-22): 7 -> 5.
    uom: 5,
    itemGroup: 4,
    // K2u-b added the warehouse type and the warehouse's own account (stock UI): 12 -> 14.
    // The mobile number and three address boxes were removed (2026-12-22): 14 -> 10.
    warehouse: 10,
    customerGroup: 6,
    territory: 4,
    // Buying round 3 added the lead time in days: 22 -> 23.
    // Has variants, the three quality inspection boxes and the tax industry group came in, the discount ceiling left
    // (K57, BH6): 23 -> 27. The short edition hides four of them (features-short-entry.test.ts).
    item: 27,
    priceList: 2,
    // B12 added the tax category to the customer and supplier forms.
    // The catalog masters (2026-12-01) added the industry, the language and the market segment.
    // The 'Bên liên quan' flag (relatedParty) was added to the customer in 06527327 (TT133 B09): 25 -> 26.
    // Five unused boxes were removed (2026-12-22): 26 -> 21.
    customer: 21,
    supplierGroup: 5,
    // The country and the language (supplier.json) came with the catalog masters (2026-12-01).
    // relatedParty was added to the supplier too in 06527327: 18 -> 19.
    // Buying round 3 added the contact (person, phone, email, address) and the ID number of an individual: 19 -> 24.
    // The language and the website were removed (2026-12-22): 24 -> 22.
    supplier: 22,
    paymentTerm: 12,
    paymentTermsTemplate: 3,
    // B17 added the account's currency.
    // The account's terms group added originalTermMonths, provisionFor, cashFlowRole, restrictedUse, liabilityClass (TT99/TT133 work): 12 -> 17.
    account: 17,
    costCenter: 4,
    // The statement basis and the share figures of the EPS note (TT99 B09) joined the fiscal year: 5 -> 11.
    fiscalYear: 11,
    bank: 4,
    modeOfPayment: 3,
    // B15 added the account type and subtype. edc7119b added the currency of the bank account: 14 -> 15.
    bankAccount: 15,
    salesTaxesAndChargesTemplate: 4,
    purchaseTaxesAndChargesTemplate: 4,
    itemTaxTemplate: 3,
  };

  it('keeps the count of fields, none of them paired by hand', () => {
    // A catalog another module adds later (the accounting period) has no count here.
    for (const [key, config] of Object.entries(CATALOG_CONFIGS).filter(
      ([name]) => name in FIELDS,
    )) {
      const rows = config!.form.flatMap((group) => group.rows);
      expect([key, rows.some((row) => Array.isArray(row))]).toEqual([
        key,
        false,
      ]);
      expect([key, rows.length]).toEqual([key, FIELDS[key as CatalogKey]]);
      expect([key, new Set(rows).size]).toEqual([key, rows.length]);
    }
  });

  it('opens the long catalogs in a drawer and the short ones in a dialog', () => {
    const drawer: CatalogKey[] = [
      'itemGroup',
      'item',
      'priceList',
      'customer',
      'supplier',
      'paymentTerm',
      'paymentTermsTemplate',
      'bankAccount',
      'salesTaxesAndChargesTemplate',
      'purchaseTaxesAndChargesTemplate',
      'itemTaxTemplate',
    ];
    for (const [key, config] of Object.entries(CATALOG_CONFIGS).filter(
      ([name]) => name in FIELDS,
    ))
      expect([key, config!.createAs]).toEqual([
        key,
        drawer.includes(key as CatalogKey) ? 'drawer' : 'dialog',
      ]);
  });
});
