// The catalogs of accounting steps B3a and B3b (supplier, payment terms, banks, modes of payment, tax templates): each has a
// config, a place in the Kế toán module and Bán hàng/Mua hàng menus, and its words in all three languages.
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import viVN from '../../client/locales/vi-VN.ts';
import zhCN from '../../client/locales/zh-CN.ts';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import {
  CATALOG_PLACES,
  catalogModule,
} from '../../client/pages/catalogs/modules.js';

const KEYS = [
  'supplierGroup',
  'supplier',
  'paymentTerm',
  'paymentTermsTemplate',
  'bank',
  'bankAccount',
  'modeOfPayment',
  'salesTaxesAndChargesTemplate',
  'purchaseTaxesAndChargesTemplate',
  'itemTaxTemplate',
] as const;
const ACCOUNTING_ONLY = [
  'bank',
  'bankAccount',
  'modeOfPayment',
  'salesTaxesAndChargesTemplate',
  'purchaseTaxesAndChargesTemplate',
  'itemTaxTemplate',
] as const;
// Their main part is a child table the form cannot enter until U2's line editor: kept out of the menu (`pending`).
const PENDING = [
  'paymentTermsTemplate',
  'modeOfPayment',
  'salesTaxesAndChargesTemplate',
  'purchaseTaxesAndChargesTemplate',
  'itemTaxTemplate',
] as const;

const catalogsOf = (locale: unknown) =>
  (locale as { catalogs: Record<string, Record<string, unknown>> }).catalogs;

describe('the catalogs of B3a and B3b', () => {
  it.each(KEYS)('%s has a config and a place in a module menu', (key) => {
    expect(CATALOG_CONFIGS[key]).toBeDefined();
    // A catalog waiting for the line editor has a config but no place: no menu entry, home card or link.
    expect(CATALOG_PLACES.some((place) => place.key === key)).toBe(
      !(PENDING as readonly string[]).includes(key),
    );
  });

  it.each(PENDING)('%s is held back until U2', (key) => {
    expect(CATALOG_CONFIGS[key]?.pending).toBe('U2');
  });

  it('puts the banks and the taxes in the accounting module', () => {
    const places = catalogModule('accounting').groups.flatMap((group) =>
      group.places.map((place) => place.key),
    );
    for (const key of ACCOUNTING_ONLY) expect(places).toContain(key);
  });

  it.each([
    ['vi-VN', viVN],
    ['en-US', enUS],
    ['zh-CN', zhCN],
  ])('has the words of every new catalog and form field in %s', (_, locale) => {
    const catalogs = catalogsOf(locale);
    for (const key of KEYS) {
      const block = catalogs[key] as Record<string, string> | undefined;
      for (const part of [
        'title',
        'description',
        'new',
        'newTitle',
        'emptyTitle',
        'emptyText',
      ])
        expect(block?.[part], `${key}.${part}`).toBeTruthy();
      expect(
        (catalogs.types as Record<string, string>)[key],
        `types.${key}`,
      ).toBeTruthy();
      for (const group of CATALOG_CONFIGS[key]!.form) {
        if (group.title)
          expect(
            (catalogs.formGroups as Record<string, string>)[
              group.title.split('.').at(-1)!
            ],
          ).toBeTruthy();
        for (const row of group.rows)
          for (const field of typeof row === 'string' ? [row] : row)
            if (field !== 'code')
              expect(
                (catalogs.fields as Record<string, string>)[field],
                `fields.${field}`,
              ).toBeTruthy();
      }
    }
  });
});
