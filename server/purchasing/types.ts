import {
  catalog,
  choice,
  field,
  link,
  partyAccountLines,
  treeOf,
} from '../catalogs/types.js';
import { supplierNaming } from '../documents/naming.js';
import type { DocumentType } from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentTone } from '../documents/tone.js';

/**
 * The catalogs of the Mua hàng module (docs/design/accounting.md 2.5 and 8; docs/design/accounting-fields/khai-bao.md:
 * Supplier, Supplier Group). Their tables are `database/main/migrations/202611271100_accounting_parties.ts`; a change to a
 * field here needs a new migration. The rules each adds to the framework's are `server/accounting/party.ts`.
 *
 * Each name is the camelCase of ERPNext's fieldname, except `name` (`supplier_name`, `supplier_group_name`) and `active` (the
 * other way round from `disabled`: "Ngừng dùng" is `PUT .../active`). `company` of the Party Account row is not a column
 * (one company).
 */
export const PURCHASING_SUBSYSTEM = 'purchasing';
export const PURCHASING_TONE: DocumentTone = 'blue';

/**
 * supplier_group.json: a tree like the customer groups, root "Tất cả nhóm nhà cung cấp" (made by the migration). Unlike a
 * customer group nothing stops a group with suppliers from becoming a group (supplier_group.py has no such check; the
 * supplier's own `validate_supplier_group` refuses a group on the next save).
 */
const supplierGroup = catalog(
  'supplierGroup',
  'supplierGroups',
  PURCHASING_SUBSYSTEM,
  null,
  { paymentTerms: link('paymentTermsTemplate', { key: 'paymentTerms' }) },
  partyAccountLines('supplierGroupAccounts', 'payable'),
  treeOf('supplierGroup'),
);

/** supplier.json. The picker of the price list narrows to buying lists (supplier.js 15). */
const supplier = catalog(
  'supplier',
  'suppliers',
  PURCHASING_SUBSYSTEM,
  'NCC',
  {
    supplierType: choice(
      'supplierType',
      ['company', 'individual', 'partnership'],
      { default: 'company' },
    ),
    supplierGroup: link('supplierGroup'),
    taxId: field('taxId', { type: 'string', maxLength: 32, searchable: true }),
    // Who to write to and ring: the request for quotation and its letter use these.
    email: field('email', { type: 'string', maxLength: 255 }),
    phone: field('phone', { type: 'string', maxLength: 64 }),
    address: field('address', { type: 'text' }),
    contactPerson: field('contactPerson', { type: 'string', maxLength: 255 }),
    // Số CCCD của nhà cung cấp là cá nhân (bảng kê thu mua không có hoá đơn): personal data, the group `identity`.
    idNumber: field('idNumber', { type: 'string', maxLength: 32 }),
    // The place a seller of a bảng kê thu mua is usually bought from (dot-4 3.1).
    buyingPlace: link('buyingPlace'),
    // B12 (khai-bao.md, Supplier `tax_category`): the tax rules pick the taxes template by it.
    taxCategory: link('taxCategory'),
    defaultPriceList: link('priceList', {
      key: 'defaultPriceList',
      pickWhere: { buying: true },
    }),
    paymentTerms: link('paymentTermsTemplate', { key: 'paymentTerms' }),
    // supplier.json `on_hold`, `hold_type`, `release_date`: what is held (all, invoices or payments) and until when.
    onHold: field('onHold', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    holdType: choice('holdType', ['all', 'invoices', 'payments'], {
      default: 'all',
      required: false,
    }),
    releaseDate: field('releaseDate', { type: 'date' }),
    isFrozen: field('isFrozen', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    // Bên liên quan (TT133 B09 V.9): the Thuyết minh splits payables and prepayments with related parties.
    relatedParty: field('relatedParty', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    // add-e4 (supplier.json): the currency its invoices are made in, the company bank account a payment to it starts with, its website
    // and the notes about it, then `country` and `language` (supplier.json).
    country: link('country'),
    language: link('language'),
    defaultCurrency: field('defaultCurrency', { type: 'string', maxLength: 8 }),
    defaultBankAccount: link('bankAccount', {
      key: 'defaultBankAccount',
      pickWhere: { isCompanyAccount: true },
      late: true,
    }),
    website: field('website', { type: 'string', maxLength: 255 }),
    supplierDetails: field('supplierDetails', {
      type: 'text',
      maxLength: 5000,
    }),
  },
  partyAccountLines('supplierAccounts', 'payable'),
  undefined,
  // Supplier Naming By: the supplier's name (a taken one is refused), or the series (buying_settings.json `supp_master_name`).
  supplierNaming,
);

/** Nơi thu mua (dot-4 3.1): named by its own name, which is its code; the head of a bảng kê thu mua takes it. */
const buyingPlace = catalog(
  'buyingPlace',
  'buyingPlaces',
  PURCHASING_SUBSYSTEM,
  null,
  { address: field('address', { type: 'text' }) },
);

/** After the supplier group, which the supplier names; the catalogs it also names are registered before this module. */
export const PURCHASING_TYPES: readonly DocumentType[] = [
  buyingPlace,
  supplierGroup,
  // The identity number is personal data: only who holds the group `identity` reads or writes it, anywhere.
  {
    ...supplier,
    fieldGroups: [
      {
        key: 'identity',
        title: 'purchasingDocs.groups.identity',
        fields: ['idNumber'],
      },
    ],
  },
].map(defineDocumentType);
