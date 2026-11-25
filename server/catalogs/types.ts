import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import type { DocumentTone } from '../documents/tone.js';

/**
 * The catalogs of the Sales and Stock modules (docs/design/catalogs.md). Their tables are
 * `database/main/migrations/202611251000_create_catalogs.ts`; a change to a field here needs a new migration.
 */

/** Each subsystem's tone, the one its module takes on the rail (docs/design/visual-language.md). */
export const CATALOG_SUBSYSTEM_TONES: Readonly<
  Record<'stock' | 'sales', DocumentTone>
> = { stock: 'teal', sales: 'orange' };

const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `catalogs.fields.${name}`,
});

/** Every catalog has a required name, which searches, filters and labels its records. */
const name = field('name', {
  type: 'string',
  required: true,
  searchable: true,
  filterable: true,
});

/** A field naming a record of another catalog; the list filters on it. */
const link = (
  catalog: string,
  options: { readonly required?: boolean } = {},
): DocumentFieldDefinition =>
  field(catalog, {
    type: 'catalog',
    catalog,
    filterable: true,
    ...options,
  });

const choice = (
  key: string,
  values: readonly string[],
  options: { readonly default?: string } = {},
): DocumentFieldDefinition =>
  field(key, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `catalogs.options.${key}.${value}`,
    })),
    required: true,
    filterable: true,
    ...options,
  });

const catalog = (
  key: string,
  collection: string,
  subsystem: 'stock' | 'sales',
  prefix: string,
  fields: DocumentTypeDefinition['fields'] = {},
  lines?: DocumentTypeDefinition['lines'],
): DocumentTypeDefinition => ({
  key,
  collection,
  kind: 'catalog',
  title: `catalogs.types.${key}`,
  subsystem,
  // A short Vietnamese prefix: the framework default `<KEY>{#####}` gives codes like CUSTOMERGROUP00001.
  numbering: { pattern: `${prefix}{#####}` },
  fields: { name, ...fields },
  ...(lines ? { lines } : {}),
});

/** In dependency order: a catalog comes after every catalog its fields name. */
export const CATALOG_TYPES: readonly DocumentType[] = [
  catalog('uom', 'uoms', 'stock', 'DVT'),
  catalog('itemGroup', 'itemGroups', 'stock', 'NH'),
  catalog('warehouse', 'warehouses', 'stock', 'KHO', {
    address: field('address', { type: 'text', maxLength: 1000 }),
  }),
  catalog('customerGroup', 'customerGroups', 'sales', 'NKH'),
  catalog('territory', 'territories', 'sales', 'KV'),
  catalog('item', 'items', 'stock', 'MH', {
    itemGroup: link('itemGroup', { required: true }),
    uom: link('uom', { required: true }),
    itemType: choice('itemType', ['goods', 'service'], { default: 'goods' }),
    note: field('note', { type: 'text' }),
  }),
  catalog('priceList', 'priceLists', 'sales', 'BG', {}, [
    {
      key: 'items',
      collection: 'priceListLines',
      title: 'catalogs.lines.items',
      fields: {
        item: link('item', { required: true }),
        price: field('price', {
          type: 'decimal',
          required: true,
          min: 0,
          digits: [18, 2],
        }),
      },
      unique: ['item'],
    },
  ]),
  catalog('customer', 'customers', 'sales', 'KH', {
    customerType: choice('customerType', ['company', 'individual'], {
      default: 'company',
    }),
    customerGroup: link('customerGroup'),
    territory: link('territory'),
    taxId: field('taxId', { type: 'string', maxLength: 32, searchable: true }),
    address: field('address', {
      type: 'text',
      maxLength: 1000,
      searchable: true,
    }),
    contactName: field('contactName', { type: 'string', searchable: true }),
    phone: field('phone', { type: 'string', maxLength: 32, searchable: true }),
    email: field('email', { type: 'string', searchable: true }),
    creditLimit: field('creditLimit', {
      type: 'decimal',
      min: 0,
      digits: [18, 2],
    }),
    creditDays: field('creditDays', { type: 'integer', min: 0 }),
  }),
].map(defineDocumentType);
