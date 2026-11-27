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

export const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `catalogs.fields.${name}`,
});

/** Every catalog has a required name, which searches, filters and labels its records. */
export const nameField = field('name', {
  type: 'string',
  required: true,
  searchable: true,
  filterable: true,
});

/** A field naming a record of another catalog; the list filters on it. Its label is `catalogs.fields.<key>`, the
 * field's own key (`defaultPriceList`), which defaults to the catalog's key when the two are the same. */
export const link = (
  catalog: string,
  options: {
    readonly required?: boolean;
    readonly key?: string;
    readonly treeNodes?: 'leaf' | 'any';
  } = {},
): DocumentFieldDefinition =>
  field(options.key ?? catalog, {
    type: 'catalog',
    catalog,
    filterable: true,
    ...(options.required === undefined ? {} : { required: options.required }),
    ...(options.treeNodes ? { treeNodes: options.treeNodes } : {}),
  });

export const choice = (
  key: string,
  values: readonly string[],
  options: { readonly default?: string; readonly required?: boolean } = {},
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

/**
 * The fields of a tree catalog (ERPNext's NestedSet doctypes: `is_group` and `parent_<doctype>`), and its declaration. The
 * parent field is the catalog's own `parent<Key>` and names the catalog itself; `lft`, `rgt` and `oldParent` are the
 * table's, never fields (`server/documents/tree.ts`). The parent field comes first, as on ERPNext's form.
 */
export const treeOf = (
  key: string,
  options: {
    readonly blockGroupWhenUsed?: boolean;
    readonly multiRoot?: boolean;
  } = {},
): Pick<DocumentTypeDefinition, 'tree'> & {
  readonly fields: DocumentTypeDefinition['fields'];
} => {
  const parentField = `parent${key.charAt(0).toUpperCase()}${key.slice(1)}`;
  return {
    fields: {
      [parentField]: field(parentField, {
        type: 'catalog',
        catalog: key,
        filterable: true,
      }),
      isGroup: field('isGroup', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
    },
    tree: { parentField, groupField: 'isGroup', ...options },
  };
};

export const catalog = (
  key: string,
  collection: string,
  subsystem: string,
  prefix: string,
  fields: DocumentTypeDefinition['fields'] = {},
  lines?: DocumentTypeDefinition['lines'],
  tree?: ReturnType<typeof treeOf>,
): DocumentTypeDefinition => ({
  key,
  collection,
  kind: 'catalog',
  title: `catalogs.types.${key}`,
  subsystem,
  // A short Vietnamese prefix: the framework default `<KEY>{#####}` gives codes like CUSTOMERGROUP00001.
  numbering: { pattern: `${prefix}{#####}` },
  fields: { name: nameField, ...tree?.fields, ...fields },
  ...(tree ? { tree: tree.tree } : {}),
  ...(lines ? { lines } : {}),
});

/** In dependency order: a catalog comes after every catalog its fields name. */
export const CATALOG_TYPES: readonly DocumentType[] = [
  catalog('uom', 'uoms', 'stock', 'DVT', {
    // A unit that counts whole things only (cái, hộp): a quantity in it must be a whole number once orders exist.
    wholeNumber: field('wholeNumber', { type: 'boolean', default: false }),
  }),
  catalog(
    'itemGroup',
    'itemGroups',
    'stock',
    'NH',
    {},
    undefined,
    treeOf('itemGroup'),
  ),
  catalog('warehouse', 'warehouses', 'stock', 'KHO', {
    address: field('address', { type: 'text', maxLength: 1000 }),
  }),
  catalog(
    'territory',
    'territories',
    'sales',
    'KV',
    {},
    undefined,
    treeOf('territory'),
  ),
  catalog('item', 'items', 'stock', 'MH', {
    itemGroup: link('itemGroup', { required: true }),
    uom: link('uom', { required: true }),
    itemType: choice('itemType', ['goods', 'service'], { default: 'goods' }),
    standardPrice: field('standardPrice', {
      type: 'decimal',
      min: 0,
      digits: [18, 2],
    }),
    // The most the item may be discounted, in percent of its price.
    maxDiscount: field('maxDiscount', {
      type: 'decimal',
      min: 0,
      max: 100,
      digits: [5, 2],
    }),
    defaultWarehouse: link('warehouse', { key: 'defaultWarehouse' }),
    description: field('description', { type: 'text' }),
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
  // After the price list, which its default price list names.
  catalog(
    'customerGroup',
    'customerGroups',
    'sales',
    'NKH',
    { defaultPriceList: link('priceList', { key: 'defaultPriceList' }) },
    undefined,
    // A group that has customers cannot be made a group (customer_group.py 44 to 50).
    treeOf('customerGroup', { blockGroupWhenUsed: true }),
  ),
  catalog('customer', 'customers', 'sales', 'KH', {
    customerType: choice('customerType', ['company', 'individual'], {
      default: 'company',
    }),
    customerGroup: link('customerGroup'),
    territory: link('territory'),
    // A customer with no price list takes its group's (docs/design/catalogs.md, "Đợt 2").
    defaultPriceList: link('priceList', { key: 'defaultPriceList' }),
    // A customer on hold takes no new transaction; the reason is for the people who lift it.
    onHold: field('onHold', { type: 'boolean', default: false }),
    holdReason: field('holdReason', { type: 'string', maxLength: 255 }),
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
