import { randomUUID } from 'node:crypto';

import type { QueryAdapter } from '@nocobase/db';

import { underTest } from '../../features/project.js';
import { installProjectMasters, nameWorkshop } from '../../project/masters.js';
import { BANKS, PROVINCES, UNIT_CONVERSIONS, UNITS } from './data.js';

/**
 * The default masters (docs/design/du-lieu-mac-dinh.md): what ERPNext installs with a company and the app dropped, and the
 * Vietnamese lists ERPNext lacks (banks, payment terms, the 34 provinces). Every row is added only when no row of that name
 * exists, so a row a person made or edited is never touched, and a second run adds nothing. Ids are fixed (`default-<kind>-<slug>`)
 * so the migration's `down` can tell the rows it made from a person's. Codes follow `catalog_names_as_codes` (the name), and
 * the search text is the one the documents build (`normalizeSearch`: lower case, no accents, "đ" as "d").
 *
 * The accounts the modes of payment point to come from the chart (`<chart>.masters.json`, server/accounting/chart-masters.ts),
 * not from here. A migration copies this file and `data.ts` whole: keep them in step (migrations are self-contained).
 */

export type InstallCount = Readonly<Record<string, number>>;

const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

/** Whether a row of that name, or the default row of that kind and name, is already there. */
const taken = (
  have: Map<string, string>,
  kind: string,
  name: string,
): boolean => have.has(name) || have.has(`id:${defaultId(kind, name)}`);

const slug = (text: string): string =>
  normal(text)
    // "m²" and "m³" must not slug to the id of "m" (the superscript is not an accent).
    .replace(/²/gu, '2')
    .replace(/³/gu, '3')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');

/** The fixed id of a default row. */
export const defaultId = (kind: string, name: string): string =>
  `default-${kind}-${slug(name)}`.slice(0, 64);

interface NamedRow {
  readonly id: string;
  readonly name: string;
}

async function existingNames(
  query: QueryAdapter,
  table: string,
): Promise<Map<string, string>> {
  const rows = await query
    .selectFrom(table)
    .select(['id', 'name'])
    .execute<NamedRow>();
  const have = new Map(rows.map((row) => [row.name, row.id]));
  // The id is taken too: a person may have renamed a default row, which keeps its id.
  for (const row of rows) have.set(`id:${row.id}`, row.id);
  return have;
}

function catalogRow(
  kind: string,
  name: string,
  search: readonly string[],
  now: Date,
): Record<string, unknown> {
  return {
    id: defaultId(kind, name),
    code: name.slice(0, 100),
    active: true,
    name,
    searchText: `|${[name, name, ...search].map(normal).join('|')}|`,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * `rebuild_tree` (nestedset.py 193 to 249) over the rows of one tree table: numbers `lft` and `rgt` depth first, the roots and the
 * children in their present `lft` order (a row just made carries a large temporary `lft`, so it follows its brothers). Only the
 * rows whose numbers change are written.
 */
async function renumber(
  query: QueryAdapter,
  table: string,
  parentColumn: string,
): Promise<void> {
  const rows = await query
    .selectFrom(table)
    .select(['id', parentColumn, 'lft', 'rgt'])
    .execute<Record<string, unknown>>();
  const children = new Map<string | null, Record<string, unknown>[]>();
  for (const row of rows) {
    const parent = (row[parentColumn] as string | null) ?? null;
    const list = children.get(parent) ?? [];
    list.push(row);
    children.set(parent, list);
  }
  for (const list of children.values())
    list.sort((a, b) => Number(a.lft) - Number(b.lft));
  let counter = 1;
  const writes: { id: string; lft: number; rgt: number }[] = [];
  const walk = (parent: string | null): void => {
    for (const row of children.get(parent) ?? []) {
      const lft = counter;
      counter += 1;
      walk(row.id as string);
      writes.push({ id: row.id as string, lft, rgt: counter });
      counter += 1;
    }
  };
  walk(null);
  const before = new Map(rows.map((row) => [row.id as string, row]));
  for (const write of writes) {
    const row = before.get(write.id);
    if (Number(row?.lft) === write.lft && Number(row?.rgt) === write.rgt)
      continue;
    await query
      .updateTable(table)
      .set({ lft: write.lft, rgt: write.rgt })
      .where('id', '=', write.id)
      .execute();
  }
}

interface TreeSpec {
  readonly table: string;
  readonly kind: string;
  readonly parent: string;
}

/**
 * Adds leaves under the node named `parentName` (the root, or a group made earlier), then renumbers the tree. Does nothing
 * when the parent is missing (nothing to hang them from). A parent that was a leaf becomes a group.
 */
async function addLeaves(
  query: QueryAdapter,
  spec: TreeSpec,
  parentName: string,
  names: readonly string[],
  now: Date,
): Promise<number> {
  const have = await existingNames(query, spec.table);
  const parentId = have.get(parentName);
  if (!parentId) return 0;
  let added = 0;
  for (const name of names) {
    if (taken(have, spec.kind, name)) continue;
    await query
      .insertInto(spec.table)
      .values({
        ...catalogRow(spec.kind, name, [], now),
        isGroup: false,
        [spec.parent]: parentId,
        oldParent: parentId,
        // A temporary place after the brothers; `renumber` gives the real numbers.
        lft: 1_000_000 + added,
        rgt: 1_000_001 + added,
      })
      .execute();
    have.set(name, defaultId(spec.kind, name));
    added += 1;
  }
  if (added) {
    await query
      .updateTable(spec.table)
      .set({ isGroup: true })
      .where('id', '=', parentId)
      .execute();
    await renumber(query, spec.table, spec.parent);
  }
  return added;
}

const ITEM_GROUPS = [
  'Sản phẩm', // Products
  'Nguyên vật liệu', // Raw Material
  'Dịch vụ', // Services
  'Bán thành phẩm', // Sub Assemblies
  'Vật tư tiêu hao', // Consumable
];
const CUSTOMER_GROUPS = [
  'Cá nhân', // Individual
  'Thương mại', // Commercial
  'Phi lợi nhuận', // Non Profit
  'Cơ quan nhà nước', // Government
];
const SUPPLIER_GROUPS = [
  'Dịch vụ', // Services
  'Trong nước', // Local
  'Nguyên vật liệu', // Raw Material
  'Điện', // Electrical
  'Phần cứng', // Hardware
  'Dược phẩm', // Pharmaceutical
  'Nhà phân phối', // Distributor
];
const WAREHOUSES = [
  'Kho chung', // Stores
  'Kho sản xuất dở dang', // Work In Progress
  'Kho thành phẩm', // Finished Goods
  'Kho hàng đang chuyển', // Goods In Transit (type Transit, set below)
];
const MODES_OF_PAYMENT: readonly (readonly [string, 'cash' | 'bank'])[] = [
  ['Tiền mặt', 'cash'], // Cash
  ['Thẻ tín dụng', 'bank'], // Credit Card
  ['Chuyển khoản', 'bank'], // Wire Transfer
  ['Hối phiếu ngân hàng', 'bank'], // Bank Draft
];
const PRICE_LISTS: readonly (readonly [string, boolean, boolean])[] = [
  ['Bảng giá mua chuẩn', true, false], // Standard Buying
  ['Bảng giá bán chuẩn', false, true], // Standard Selling
];
/** name, based on, days, months (`payment_term.json`: "Day(s) after invoice date" and "Month(s) after the end of the invoice month"). */
const PAYMENT_TERMS: readonly (readonly [string, string, number, number])[] = [
  ['Thanh toán ngay', 'daysAfterInvoiceDate', 0, 0],
  ['15 ngày', 'daysAfterInvoiceDate', 15, 0],
  ['30 ngày', 'daysAfterInvoiceDate', 30, 0],
  ['45 ngày', 'daysAfterInvoiceDate', 45, 0],
  ['Cuối tháng', 'monthsAfterEndOfInvoiceMonth', 0, 0],
];
/** id, title: the 12 departments of `create_default_departments`. */
const DEPARTMENTS: readonly (readonly [string, string])[] = [
  ['KT', 'Phòng Kế toán'], // Accounts
  ['MKT', 'Phòng Marketing'], // Marketing
  ['KD', 'Phòng Kinh doanh'], // Sales
  ['MH', 'Phòng Mua hàng'], // Purchase
  ['DH', 'Phòng Điều hành'], // Operations
  ['SX', 'Phòng Sản xuất'], // Production
  ['GN', 'Phòng Giao nhận'], // Dispatch
  ['CSKH', 'Phòng Chăm sóc khách hàng'], // Customer Service
  ['NS', 'Phòng Hành chính Nhân sự'], // Human Resources
  ['BGD', 'Ban giám đốc'], // Management
  ['QLCL', 'Phòng Quản lý chất lượng'], // Quality Management
  ['NCPT', 'Phòng Nghiên cứu và Phát triển'], // Research & Development
];

/** What does not depend on the company: units, the groups, the territories, the banks and the payment terms. */
export async function installCommonMasters(
  query: QueryAdapter,
): Promise<InstallCount> {
  const now = new Date();
  const count: Record<string, number> = {};

  // Units.
  const units = await existingNames(query, 'uoms');
  count.uoms = 0;
  for (const [name, symbol, whole, words] of UNITS) {
    if (taken(units, 'uom', name)) continue;
    await query
      .insertInto('uoms')
      .values({
        ...catalogRow('uom', name, [symbol, words], now),
        wholeNumber: whole === 1,
        symbol: symbol || null,
        description: null,
      })
      .execute();
    units.set(name, defaultId('uom', name));
    count.uoms += 1;
  }

  // The common conversions between those units; a pair already there, whichever way round, keeps the value a person gave it.
  const pairs = new Set(
    (await query.selectFrom('uomConversions').select(['fromUom', 'toUom']).execute<{ fromUom: string; toUom: string }>())
      .flatMap((row) => [`${row.fromUom}|${row.toUom}`, `${row.toUom}|${row.fromUom}`]),
  );
  count.uomConversions = 0;
  for (const [, from, to, factor] of UNIT_CONVERSIONS) {
    // Only between the units the app installed: a unit a person made under the same name is theirs.
    const fromUom = units.get(from);
    const toUom = units.get(to);
    if (!fromUom?.startsWith('default-uom-') || !toUom?.startsWith('default-uom-')) continue;
    if (pairs.has(`${fromUom}|${toUom}`)) continue;
    await query
      .insertInto('uomConversions')
      .values({ id: randomUUID(), fromUom, toUom, factor, createdAt: now, updatedAt: now })
      .execute();
    count.uomConversions += 1;
  }

  count.itemGroups = await addLeaves(
    query,
    { table: 'itemGroups', kind: 'itemgroup', parent: 'parentItemGroup' },
    'Tất cả nhóm hàng',
    ITEM_GROUPS,
    now,
  );
  count.customerGroups = await addLeaves(
    query,
    {
      table: 'customerGroups',
      kind: 'customergroup',
      parent: 'parentCustomerGroup',
    },
    'Tất cả nhóm khách hàng',
    CUSTOMER_GROUPS,
    now,
  );
  count.supplierGroups = await addLeaves(
    query,
    {
      table: 'supplierGroups',
      kind: 'suppliergroup',
      parent: 'parentSupplierGroup',
    },
    'Tất cả nhóm nhà cung cấp',
    SUPPLIER_GROUPS,
    now,
  );
  const territory: TreeSpec = {
    table: 'territories',
    kind: 'territory',
    parent: 'parentTerritory',
  };
  count.territories = await addLeaves(
    query,
    territory,
    'Tất cả khu vực',
    ['Việt Nam', 'Phần còn lại của thế giới'],
    now,
  );
  count.provinces = await addLeaves(
    query,
    territory,
    'Việt Nam',
    PROVINCES.map(([name]) => name),
    now,
  );

  // Banks: the short name is the record's name; the full name, SWIFT and Napas BIN are searchable (no column holds the first
  // and the last yet).
  const banks = await existingNames(query, 'banks');
  count.banks = 0;
  for (const [name, fullName, swift, bin] of BANKS) {
    if (taken(banks, 'bank', name)) continue;
    await query
      .insertInto('banks')
      .values({
        ...catalogRow('bank', name, [fullName, swift, bin], now),
        swiftNumber: swift || null,
        website: null,
      })
      .execute();
    count.banks += 1;
  }

  // Payment terms and one template of the same name for each (one row of 100 %).
  const terms = await existingNames(query, 'paymentTerms');
  const templates = await existingNames(query, 'paymentTermsTemplates');
  count.paymentTerms = 0;
  count.paymentTermsTemplates = 0;
  for (const [name, basedOn, days, months] of PAYMENT_TERMS) {
    const termId = terms.get(name) ?? defaultId('term', name);
    if (!taken(terms, 'term', name)) {
      await query
        .insertInto('paymentTerms')
        .values({
          ...catalogRow('term', name, [], now),
          invoicePortion: 100,
          dueDateBasedOn: basedOn,
          creditDays: days,
          creditMonths: months,
          description: null,
        })
        .execute();
      count.paymentTerms += 1;
    }
    if (taken(templates, 'termtpl', name)) continue;
    const templateId = defaultId('termtpl', name);
    await query
      .insertInto('paymentTermsTemplates')
      .values({
        ...catalogRow('termtpl', name, [], now),
        allocatePaymentBasedOnPaymentTerms: false,
      })
      .execute();
    await query
      .insertInto('paymentTermsTemplateDetails')
      .values({
        id: `${templateId}-1`.slice(0, 64),
        documentId: templateId,
        sort: 0,
        paymentTerm: termId,
        description: null,
        invoicePortion: 100,
        dueDateBasedOn: basedOn,
        creditDays: days,
        creditMonths: months,
      })
      .execute();
    count.paymentTermsTemplates += 1;
  }
  // Project edition: this repository's own masters (server/project/masters.ts); the core's tests count the core's rows alone.
  if (!underTest) await installProjectMasters(query);
  return count;
}

/**
 * What ERPNext makes when it makes a company (and the app has one from its first migration): the warehouses, the price lists, the
 * modes of payment and the departments. Run when the company is declared, and by the migration for a company already declared.
 */
export async function installCompanyMasters(
  query: QueryAdapter,
): Promise<InstallCount> {
  const now = new Date();
  const count: Record<string, number> = {};
  count.warehouses = await addLeaves(
    query,
    { table: 'warehouses', kind: 'warehouse', parent: 'parentWarehouse' },
    'Tất cả kho',
    WAREHOUSES,
    now,
  );
  // ERPNext's "Goods In Transit" is of type Transit, and a company with no transit warehouse of its own takes it.
  const transit = (await existingNames(query, 'warehouses')).get('Kho hàng đang chuyển');
  if (transit) {
    await query
      .updateTable('warehouses')
      .set({ warehouseType: 'transit' })
      .where('id', '=', transit)
      .where('warehouseType', 'is', null)
      .execute();
    await query
      .updateTable('companies')
      .set({ defaultInTransitWarehouse: transit })
      .where('defaultInTransitWarehouse', 'is', null)
      .execute();
  }
  // The workshop and the finished goods warehouse of Thiết lập sản xuất (ERPNext fills them when it makes the company), where still empty.
  for (const [field, name] of [
    ['defaultWipWarehouseId', 'Kho sản xuất dở dang'],
    ['defaultFgWarehouseId', 'Kho thành phẩm'],
  ] as const) {
    const id = (await existingNames(query, 'warehouses')).get(name);
    if (id)
      await query
        .updateTable('manufacturingSettings')
        .set({ [field]: id })
        .where(field, 'is', null)
        .execute();
  }
  // Project edition: dtvina
  if (!underTest) await nameWorkshop(query);

  const lists = await existingNames(query, 'priceLists');
  count.priceLists = 0;
  for (const [name, buying, selling] of PRICE_LISTS) {
    if (taken(lists, 'pricelist', name)) continue;
    await query
      .insertInto('priceLists')
      .values({
        ...catalogRow('pricelist', name, [], now),
        buying,
        selling,
      })
      .execute();
    count.priceLists += 1;
  }

  const modes = await existingNames(query, 'modeOfPayments');
  count.modesOfPayment = 0;
  for (const [name, type] of MODES_OF_PAYMENT) {
    if (taken(modes, 'mode', name)) continue;
    await query
      .insertInto('modeOfPayments')
      .values({ ...catalogRow('mode', name, [], now), modeType: type })
      .execute();
    count.modesOfPayment += 1;
  }

  // Departments: top-level units (the organisation allows many roots and has no "All Departments" row). A unit of that title or
  // that code (codes are unique ignoring case) is left alone. No head, no member.
  const units = await query
    .selectFrom('orgUnits')
    .select(['id', 'title', 'sortOrder'])
    .execute<{ id: string; title: string; sortOrder: number }>();
  const titles = new Set(units.map((unit) => unit.title));
  const ids = new Set(units.map((unit) => unit.id.toLowerCase()));
  let sort = units.reduce(
    (max, unit) => Math.max(max, Number(unit.sortOrder)),
    0,
  );
  count.departments = 0;
  for (const [id, title] of DEPARTMENTS) {
    if (titles.has(title) || ids.has(id.toLowerCase())) continue;
    sort += 1;
    await query
      .insertInto('orgUnits')
      .values({
        id,
        title,
        parentId: null,
        headId: null,
        sortOrder: sort,
        active: true,
        createdAt: now,
        updatedAt: now,
        tone: null,
      })
      .execute();
    count.departments += 1;
  }
  if (count.departments) {
    const state = (await query
      .selectFrom('orgState')
      .select(['version'])
      .where('id', '=', 1)
      .execute());
    if (state.length)
      await query
        .updateTable('orgState')
        .set({ version: Number(state[0].version) + 1 })
        .where('id', '=', 1)
        .execute();
  }
  return count;
}
