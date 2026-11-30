import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The code of a catalog ERPNext names by a field of its own is that name from now on (the owner's order of 2026-11-30, "Bám theo
 * erpnext á", G18 and G45 of the audit): `autoname: field:uom_name` and the like, so the series no longer issues `DVT00001`, and the
 * name is unique. Data only, no column changes: the physical `code` column stays the key Excel, search and the pickers use.
 *
 * - A catalog named by its name field takes `code = name`: the units, item groups, warehouses, territories, price lists, customer and
 *   supplier groups, fiscal years, accounting periods, payment terms and templates, banks and their types, modes of payment, the tax
 *   and item tax templates, tax categories, subscription plans, journal templates, bank transaction rules, accounting dimensions,
 *   asset categories, locations, shift factors, currencies, finance books, and the financial report templates and account categories.
 * - An account or a cost centre takes `number - name`, or the name alone when it has no number (`get_autoname_with_number`).
 * - A customer or a supplier takes its name too: both settings start on "Customer Name" / "Supplier Name", their defaults.
 *   An item keeps the code it has (Item Code is typed by hand).
 *
 * Two records that would take the same name (compared without regard to case) cannot both keep it. The older keeps it and the later
 * one is renamed `name (2)`, `name (3)`…; a customer takes ERPNext's own ` - N` (`customer.py:144-160`). The dev data held such
 * names (the audit made three warehouses called "[e2e] audit kho"): they are test data, renamed rather than deleted so nothing that
 * names them by id is lost. `searchText` starts with the normalised code; its first part follows.
 *
 * Self-contained. `down` cannot give the series numbers back (they were issued, not derived): it leaves the codes as they are, and the
 * numbering of the series carries on from its counter.
 */
const BY_NAME = [
  'uoms',
  'itemGroups',
  'warehouses',
  'territories',
  'priceLists',
  'customerGroups',
  'supplierGroups',
  'fiscalYears',
  'accountingPeriods',
  'paymentTerms',
  'paymentTermsTemplates',
  'banks',
  'bankAccountTypes',
  'bankAccountSubtypes',
  'modeOfPayments',
  'salesTaxesAndChargesTemplates',
  'purchaseTaxesAndChargesTemplates',
  'itemTaxTemplates',
  'taxCategories',
  'subscriptionPlans',
  'journalEntryTemplates',
  'bankTransactionRules',
  'accountingDimensions',
  'assetCategories',
  'locations',
  'assetShiftFactors',
  'currencies',
  'financeBooks',
  'financialReportTemplates',
  'accountCategories',
] as const;

/** The same two kinds with a number part, and the parties whose repeat gets ` - N`. */
const BY_NUMBER = [
  ['accounts', 'accountNumber'],
  ['costCenters', 'costCenterNumber'],
] as const;
const PARTIES = ['customers', 'suppliers'] as const;

interface Row {
  id: string;
  code: string | null;
  name: string | null;
  searchText: string | null;
  number?: string | null;
}

/** `normalizeSearch` of the documents: lower case, no accents, "đ" as "d". */
const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

const migration: MigrationDefinition = defineMigration({
  name: '202611302910_catalog_names_as_codes',
  async up({ query }) {
    const run = async (
      table: string,
      numberColumn: string | undefined,
      suffix: (name: string, n: number) => string,
    ): Promise<void> => {
      const rows = await query
        .selectFrom(table)
        .select(
          numberColumn
            ? ['id', 'code', 'name', 'searchText', numberColumn]
            : ['id', 'code', 'name', 'searchText'],
        )
        .orderBy('createdAt', 'asc')
        .orderBy('id', 'asc')
        .execute<Record<string, unknown>>();
      const used = new Set<string>();
      for (const raw of rows) {
        const row = raw as unknown as Row;
        let name = (row.name ?? '').trim();
        if (!name) continue;
        const number = numberColumn
          ? (typeof raw[numberColumn] === 'string' ? raw[numberColumn] : '').trim()
          : '';
        const keyOf = (text: string): string =>
          number ? `${number} - ${text}` : text;
        let n = 1;
        while (used.has(keyOf(name).toLowerCase())) {
          n += 1;
          name = suffix((row.name ?? '').trim(), n);
        }
        const key = keyOf(name).slice(0, 100);
        used.add(key.toLowerCase());
        if (key === row.code && name === row.name) continue;
        const text = row.searchText ?? '';
        const rest = text.startsWith('|') ? text.slice(text.indexOf('|', 1)) : '';
        await query
          .updateTable(table)
          .set({
            code: key,
            ...(name === row.name ? {} : { name }),
            searchText: rest ? `|${normal(key)}${rest}` : text,
          })
          .where('id', '=', row.id)
          .execute();
      }
    };
    const repeated = (name: string, n: number): string => `${name} (${n})`;
    for (const table of BY_NAME) await run(table, undefined, repeated);
    for (const [table, column] of BY_NUMBER) await run(table, column, repeated);
    // ERPNext's own rule for a customer (the first repeat is "name - 1"); a supplier is refused on a repeat, so it is renamed the same way.
    for (const table of PARTIES)
      await run(table, undefined, (name, n) => `${name} - ${n - 1}`);
  },
  async down() {
    // The series numbers were issued, not derived from anything: they cannot be given back. The names stay as the codes.
  },
});

export default migration;
