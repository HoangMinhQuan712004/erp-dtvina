import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import {
  accountingServiceToken,
  type AccountingService,
} from '../../../../server/accounting/service.js';
import { listChartTemplates } from '../../../../server/accounting/chart.js';
import {
  openingInvoiceServiceToken,
  type OpeningInvoiceService,
} from '../../../../server/accounting/opening-invoices.js';
import {
  reconciliationServiceToken,
  type ReconcileInput,
  type ReconciliationService,
} from '../../../../server/accounting/reconciliation.js';
import { createTaxTemplates } from '../../../../server/accounting/taxes-setup.js';
import {
  documentServiceToken,
  type DocumentCaller,
  type DocumentService,
} from '../../../../server/documents/service.js';
import { documentRegistryToken } from '../../../../server/documents/registry.js';
import { numberingServiceToken } from '../../../../server/numbering/service.js';
import { requestTelemetryStore } from '../../../../server/telemetry/request-store.js';
import {
  BANK_ACCOUNTS,
  BANK_LEDGER_ACCOUNTS,
  BANK_PARENT_ACCOUNT,
  BANKS,
  COMPANY_NAME,
  COMPANY_TAX_ID,
  DEFAULT_COMPANY_NAME,
  COST_CENTER_TREE,
  CUSTOMER_GROUP_TREE,
  CUSTOMERS,
  FISCAL_YEARS,
  ITEM_GROUP_TREE,
  ITEM_TAX_TEMPLATE_NAMES,
  ITEMS,
  JOURNAL_ENTRIES,
  MODES_OF_PAYMENT,
  PAYMENT_TERMS,
  PAYMENT_TERMS_TEMPLATES,
  PRICE_LISTS,
  SAMPLE_ACCOUNTS,
  SAMPLE_COST_CENTERS,
  SUPPLIER_GROUP_TREE,
  SUPPLIERS,
  TERRITORY_TREE,
  UNITS_OF_MEASURE,
  type TreeNode,
} from './accounting-sample-data.js';
import {
  INVOICES,
  OPENING_INVOICES,
  ADVANCE_RECONCILIATION,
  PARTIAL_RECEIPT,
  PAYMENTS,
  itemName,
  partyName,
  type InvoiceSeed,
} from './accounting-sample-invoices.js';

/** The chart the sample data is written for; loaded only when the books hold no accounts at all. */
export const SAMPLE_CHART = 'vn_tt99_2025';

export interface SeedCount {
  /** Records made by this run (or that a dry run would make). */
  created: number;
  /** Records that were already there and left alone. */
  existing: number;
}
export type SeedReport = Record<string, SeedCount>;

export interface SeedOptions {
  /** The username to write as; the oldest account when left out. */
  readonly username?: string | undefined;
  /** Count what would be made and write nothing. */
  readonly dryRun?: boolean | undefined;
}

export interface SeedResult {
  readonly report: SeedReport;
  readonly notes: readonly string[];
  readonly userId: string;
}

/** Digits of a name, stable between runs: the sample phone numbers and tax numbers come from it. */
function hashOf(text: string): number {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/** Vietnamese tax number checksum (the ninth-digit weights of the tax authority): 10 digits whose last one checks the rest. */
const TAX_WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];
export function taxIdChecksumOk(taxId: string): boolean {
  if (!/^\d{10}$/u.test(taxId)) return false;
  const sum = TAX_WEIGHTS.reduce(
    (total, weight, index) => total + weight * Number(taxId[index]),
    0,
  );
  return (10 - (sum % 11)) % 11 === Number(taxId[9]);
}

/** A made-up but valid ten-digit tax number for `seed`. */
export function sampleTaxId(seed: string): string {
  const prefix = ['01', '03', '08', '02', '04'][hashOf(seed) % 5]!;
  let body = prefix + String(hashOf(`${seed}#`) % 10_000_000).padStart(7, '0');
  for (;;) {
    const sum = TAX_WEIGHTS.reduce(
      (total, weight, index) => total + weight * Number(body[index]),
      0,
    );
    const check = (10 - (sum % 11)) % 11;
    if (check < 10) return `${body}${check}`;
    // A check digit of 10 does not exist: move the last body digit on.
    body = `${body.slice(0, 8)}${(Number(body[8]) + 1) % 10}`;
  }
}

const slug = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '.')
    .replace(/^\.+|\.+$/gu, '')
    .slice(0, 40);

const samplePhone = (seed: string): string =>
  `09${String(hashOf(`${seed}%`) % 100_000_000).padStart(8, '0')}`;

const EMAIL_SKIP = new Set([
  'cong',
  'ty',
  'tnhh',
  'co',
  'phan',
  'mot',
  'thanh',
  'vien',
  'thuong',
  'mai',
  'va',
  'dich',
  'vu',
  'san',
  'xuat',
  'dau',
  'tu',
  'phat',
  'trien',
  'uy',
  'ban',
  'nhan',
  'dan',
  'quan',
  'so',
  'cuc',
  'truong',
  'benh',
  'dai',
  'hoc',
  'sieu',
  'thi',
  'chuoi',
  'cua',
  'hang',
  'phan',
  'phoi',
]);

/** The address a business would give: the first words of its name that are not the legal form, under an example domain. */
function sampleEmail(name: string): string {
  const words = slug(name).split('.');
  const kept = words.filter((word) => !EMAIL_SKIP.has(word));
  return `${(kept.length ? kept : words).slice(0, 3).join('.')}@example.vn`;
}

const roundTo = (value: number, step: number): number =>
  Math.round(value / step) * step;

type Row = Record<string, unknown>;

/** Writes the sample data through the services, as a person's entries would go: every rule, number and audit row. */
class Seeder {
  readonly report: SeedReport = {};
  readonly notes: string[] = [];
  private readonly cache = new Map<string, Map<string, Row>>();
  private placeholders = 0;

  constructor(
    private readonly documents: DocumentService,
    private readonly caller: DocumentCaller,
    private readonly dryRun: boolean,
  ) {}

  /** Forgets what was read, after something outside the seeder wrote records (the chart loader). */
  reset(): void {
    this.cache.clear();
  }

  private count(type: string): SeedCount {
    return (this.report[type] ??= { created: 0, existing: 0 });
  }

  /** Counts a record found and left alone (a record the caller looked up itself). */
  skip(type: string): void {
    this.count(type).existing += 1;
  }

  /** One record with its lines. */
  read(type: string, id: string): Promise<{ lines?: unknown }> {
    return this.documents.get(this.caller, type, id);
  }

  /** Edits a record through the service (rules and audit run); the cached copies are forgotten. */
  async update(
    type: string,
    id: string,
    values: Row,
    lines?: Record<string, readonly { values: Row }[]>,
  ): Promise<void> {
    await this.documents.update(this.caller, type, id, values, lines);
    this.cache.clear();
  }

  /** Every record of the type by its key (`name`, or the account number), read once. */
  async records(type: string, key = 'name'): Promise<Map<string, Row>> {
    const cacheKey = `${type}:${key}`;
    const hit = this.cache.get(cacheKey);
    if (hit) return hit;
    const map = new Map<string, Row>();
    for (let offset = 0; ; offset += 200) {
      const page = await this.documents.list(this.caller, type, {
        limit: 200,
        offset,
      });
      for (const item of page.items) {
        const value = item[key];
        if (typeof value === 'string' && value && !map.has(value))
          map.set(value, item as Row);
      }
      if (!page.hasMore) break;
    }
    this.cache.set(cacheKey, map);
    return map;
  }

  /** The id of the record with this key; makes it when it is missing. Returns an id in either case. */
  async ensure(
    type: string,
    key: string,
    values: Row,
    options: {
      lines?: Record<string, readonly { values: Row }[]>;
      by?: string;
    } = {},
  ): Promise<string> {
    const by = options.by ?? 'name';
    const map = await this.records(type, by);
    const found = map.get(key);
    const count = this.count(type);
    if (found) {
      count.existing += 1;
      return String(found.id);
    }
    count.created += 1;
    if (this.dryRun) {
      this.placeholders += 1;
      const placeholder = { id: `dry-${this.placeholders}`, [by]: key };
      map.set(key, placeholder);
      return placeholder.id;
    }
    const record = await this.documents.create(this.caller, type, {
      values,
      ...(options.lines ? { lines: options.lines } : {}),
    });
    map.set(key, record as Row);
    return String(record.id);
  }

  /**
   * A journal entry found by its remark, or made and approved (which posts it) when missing. An entry that exists is left alone
   * whatever its state, so a person's later cancel or edit stays.
   */
  async ensureJournal(
    remark: string,
    values: Row,
    lines: readonly { values: Row }[],
  ): Promise<void> {
    const before = this.count('journalEntry').created;
    const id = await this.ensure(
      'journalEntry',
      remark,
      { ...values, userRemark: remark },
      { lines: { accounts: lines }, by: 'userRemark' },
    );
    if (this.dryRun || this.count('journalEntry').created === before) return;
    await this.documents.transition(this.caller, 'journalEntry', id, 'submit');
  }

  /**
   * An invoice found by its remarks, or made and approved (which posts it) when missing; a draft stays a draft. An invoice that
   * exists is left alone whatever its state. Returns its id, or null in a dry run's placeholder case never (a placeholder id).
   */
  async ensureInvoice(
    type: InvoiceSeed['kind'],
    remark: string,
    values: Row,
    items: readonly { values: Row }[],
    approve: boolean,
  ): Promise<string> {
    const before = this.count(type).created;
    const id = await this.ensure(
      type,
      remark,
      { ...values, remarks: remark },
      { lines: { items }, by: 'remarks' },
    );
    if (this.dryRun || this.count(type).created === before || !approve)
      return id;
    await this.documents.transition(this.caller, type, id, 'submit');
    return id;
  }

  /**
   * A payment entry found by its remarks, or made and approved (which posts it) when missing. One that exists is left alone
   * whatever its state.
   */
  async ensurePayment(
    remark: string,
    values: Row,
    references: readonly { values: Row }[],
  ): Promise<void> {
    const before = this.count('paymentEntry').created;
    const id = await this.ensure(
      'paymentEntry',
      remark,
      { ...values, remarks: remark, customRemarks: true },
      { lines: { references }, by: 'remarks' },
    );
    if (this.dryRun || this.count('paymentEntry').created === before) return;
    await this.documents.transition(this.caller, 'paymentEntry', id, 'submit');
  }

  /**
   * Applies one pair through the reconciliation service (rules, ledgers and audit rows as the tool's own). Nothing is written in a
   * dry run.
   */
  async reconcile(
    service: ReconciliationService,
    input: ReconcileInput,
  ): Promise<void> {
    if (this.dryRun) return;
    await service.reconcile(this.caller, input);
  }

  /**
   * An opening invoice made through the opening invoice tool when no invoice carries its number in the remarks. One that exists is
   * left alone whatever its state. Nothing is written in a dry run.
   */
  async ensureOpeningInvoice(
    service: OpeningInvoiceService,
    kind: 'sales' | 'purchase',
    row: {
      party: string;
      invoiceNumber: string;
      outstandingAmount: number;
      postingDate: string;
      dueDate?: string;
    },
  ): Promise<void> {
    const type = kind === 'sales' ? 'salesInvoice' : 'purchaseInvoice';
    const found = [...(await this.records(type, 'remarks')).keys()].some(
      (remarks) => remarks.includes(row.invoiceNumber),
    );
    const count = this.count(type);
    if (found) {
      count.existing += 1;
      return;
    }
    count.created += 1;
    if (this.dryRun) return;
    const done = await service.create(this.caller, {
      invoiceType: kind,
      invoices: [row],
    });
    const failure =
      done.mode === 'now'
        ? done.outcome.results.find((result) => !result.ok)
        : undefined;
    if (failure && !failure.ok)
      throw new Error(`Opening invoice ${row.invoiceNumber}: ${failure.message}`);
    this.cache.clear();
  }

  /** Makes a branch under a node that exists; a group has children, a leaf none. Returns the ids of the leaves by name. */
  async tree(
    type: string,
    parentField: string,
    rootName: string,
    nodes: readonly TreeNode[],
  ): Promise<Map<string, string>> {
    const root = (await this.records(type)).get(rootName);
    if (!root)
      throw new Error(`The root "${rootName}" of ${type} does not exist.`);
    const leaves = new Map<string, string>();
    const walk = async (
      parentId: string,
      branch: readonly TreeNode[],
    ): Promise<void> => {
      for (const node of branch) {
        const isGroup = Boolean(node.children?.length);
        const id = await this.ensure(type, node.name, {
          name: node.name,
          [parentField]: parentId,
          isGroup,
        });
        if (isGroup) await walk(id, node.children!);
        else leaves.set(node.name, id);
      }
    };
    await walk(String(root.id), nodes);
    return leaves;
  }
}

/** The user the sample is written as: named, or the oldest account that is not deleted. */
async function pickUser(
  app: Application,
  username: string | undefined,
): Promise<{ id: string; name: string; account: string }> {
  const connection = app.container.resolve(databaseManagerToken).connection();
  let query = connection.query
    .selectFrom('user')
    .select(['id', 'name', 'username'])
    .where('deletedAt', 'is', null);
  if (username) query = query.where('username', '=', username);
  const row = await query
    .orderBy('createdAt', 'asc')
    .executeTakeFirst<{ id: string; name: string; username: string | null }>();
  if (!row)
    throw new Error(
      username
        ? `There is no account with the username ${username}.`
        : 'There is no account to write the sample data as.',
    );
  return { id: row.id, name: row.name, account: row.username ?? row.name };
}

/** Item tax templates, sales and purchase VAT: the ones the chart loader makes, made again only when one is missing. */
async function ensureTaxTemplates(
  app: Application,
  seeder: Seeder,
  userId: string,
  dryRun: boolean,
): Promise<void> {
  const required: readonly [string, string][] = [
    ['salesTaxesAndChargesTemplate', 'Thuế GTGT 10%'],
    ['purchaseTaxesAndChargesTemplate', 'Thuế GTGT được khấu trừ 10%'],
    ['itemTaxTemplate', 'Thuế GTGT 0%'],
    ['itemTaxTemplate', 'Thuế GTGT 5%'],
    ['itemTaxTemplate', 'Thuế GTGT 8%'],
    ['itemTaxTemplate', 'Thuế GTGT 10%'],
    ['itemTaxTemplate', 'Không chịu thuế GTGT'],
    ['itemTaxTemplate', 'Không kê khai, tính nộp thuế GTGT'],
  ];
  const missing: string[] = [];
  for (const [type, name] of required)
    if (!(await seeder.records(type)).has(name)) missing.push(name);
  if (!missing.length) return;
  if (dryRun) {
    seeder.notes.push(`Tax templates to make: ${missing.join('; ')}.`);
    return;
  }
  const accounting = app.container.resolve(accountingServiceToken);
  const company = await accounting.company();
  const template = listChartTemplates().find(
    (item) => item.key === company.chartOfAccounts,
  );
  if (!template?.taxes) {
    seeder.notes.push(
      `The tax templates ${missing.join('; ')} are missing and the chart has no taxes file to make them from.`,
    );
    return;
  }
  const accounts = new Map<string, string>();
  for (const [number, row] of await seeder.records('account', 'accountNumber'))
    if (!row.isGroup) accounts.set(number, String(row.id));
  const registry = app.container.resolve(documentRegistryToken);
  const numbering = app.container.resolve(numberingServiceToken);
  const type = (key: string) => {
    const found = registry.get(key);
    if (!found) throw new Error(`The document type ${key} is not registered.`);
    return found;
  };
  const plans = {
    sales: await numbering.plan('salesTaxesAndChargesTemplate', {}),
    purchase: await numbering.plan('purchaseTaxesAndChargesTemplate', {}),
    item: await numbering.plan('itemTaxTemplate', {}),
  };
  const connection = app.container.resolve(databaseManagerToken).connection();
  const result = await connection.transaction((tx) =>
    createTaxTemplates(tx, template.taxes!, {
      userId,
      numbering,
      plans,
      types: {
        sales: type('salesTaxesAndChargesTemplate'),
        purchase: type('purchaseTaxesAndChargesTemplate'),
        item: type('itemTaxTemplate'),
      },
      accounts,
      costCenter: String(company.costCenter ?? ''),
    }),
  );
  seeder.notes.push(
    `Tax templates made again from the chart: ${result.created.join('; ') || 'none'}.`,
  );
  seeder.reset();
}

/** Loads the chart when the books have no account at all (a fresh database). Never replaces an existing chart. */
async function ensureChart(
  accounting: AccountingService,
  seeder: Seeder,
  userId: string,
  dryRun: boolean,
): Promise<void> {
  if ((await seeder.records('account', 'accountNumber')).size) return;
  if (dryRun) {
    seeder.notes.push(`The chart ${SAMPLE_CHART} would be loaded.`);
    return;
  }
  await accounting.loadTemplate(userId, SAMPLE_CHART);
  seeder.reset();
  seeder.notes.push(
    `The chart ${SAMPLE_CHART} was loaded (no accounts existed).`,
  );
}

/**
 * Writes the sample data of the accounting, sales and purchasing screens. Everything goes through `DocumentService`, so the
 * rules, the numbers, the tree columns and the audit trail work as for a person; a record found by its name is left alone.
 */
export async function seedAccountingSample(
  app: Application,
  options: SeedOptions = {},
): Promise<SeedResult> {
  const dryRun = options.dryRun === true;
  const user = await pickUser(app, options.username);
  const authorization = app.container.resolve(authorizationToken);
  const caller: DocumentCaller = {
    authz: authorization.for({ principal: { type: 'user', id: user.id } }),
    userId: user.id,
  };
  const documents = app.container.resolve(documentServiceToken);
  const accounting = app.container.resolve(accountingServiceToken);
  const seeder = new Seeder(documents, caller, dryRun);
  const run = () => work(app, seeder, accounting, user.id, dryRun);
  await requestTelemetryStore.run(
    {
      caller: () => ({
        userId: user.id,
        userName: user.name,
        account: user.account,
      }),
      requestId: randomUUID(),
    },
    run,
  );
  return { report: seeder.report, notes: seeder.notes, userId: user.id };
}

async function work(
  app: Application,
  seeder: Seeder,
  accounting: AccountingService,
  userId: string,
  dryRun: boolean,
): Promise<void> {
  await ensureChart(accounting, seeder, userId, dryRun);
  await ensureTaxTemplates(app, seeder, userId, dryRun);

  // Company: the tax number when it is empty, and a made-up name when the name is empty or still the default "Công ty". A name
  // the person chose stays. The root cost centre follows the name (`updateCompany`), so this runs before the cost centres.
  const company = await accounting.company();
  const name = (company.companyName ?? '').trim();
  const patch: { companyName?: string; taxId?: string } = {};
  if (!name || name === DEFAULT_COMPANY_NAME) patch.companyName = COMPANY_NAME;
  if (!company.taxId) patch.taxId = COMPANY_TAX_ID;
  if (Object.keys(patch).length) {
    if (!dryRun) await accounting.updateCompany(userId, patch);
    if (patch.companyName)
      seeder.notes.push(
        `The company's name was "${name}": set to "${COMPANY_NAME}".`,
      );
    if (patch.taxId)
      seeder.notes.push(
        `The company's tax number was empty: set to ${COMPANY_TAX_ID}.`,
      );
  }

  const accounts = await seeder.records('account', 'accountNumber');
  const accountId = (number: string): string => {
    const row = accounts.get(number);
    if (!row) throw new Error(`The chart has no account ${number}.`);
    return String(row.id);
  };

  // Cost centres below the company's root (the root's name is the company's). The name is read again: it may have just
  // changed above, and the root was renamed with it (a dry run changes nothing, so it reads the old name).
  const centers = await seeder.tree(
    'costCenter',
    'parentCostCenter',
    (await accounting.company()).companyName,
    COST_CENTER_TREE,
  );
  const sellingCenter = centers.get(SAMPLE_COST_CENTERS.selling);
  const buyingCenter = centers.get(SAMPLE_COST_CENTERS.buying);

  for (const year of FISCAL_YEARS)
    await seeder.ensure('fiscalYear', year.name, {
      name: year.name,
      yearStartDate: year.start,
      yearEndDate: year.end,
    });

  // Bank ledger accounts. The chart loads 112 as the one ledger account of type Bank; the correct shape is 112 as a group
  // with one ledger account per company bank account below it. A development database may still hold the older shape (112
  // the default and the first bank account's ledger, 1121 and 1122 beside it), so the order matters (account.py: an account
  // the company names as a default, or one that bank accounts use, cannot become a group): open the ledger accounts, point
  // the company, the bank accounts and the payment modes at them, make 112 a group, then move the ledger accounts below it.
  const bankParentRow = accounts.get(BANK_PARENT_ACCOUNT);
  if (!bankParentRow)
    throw new Error(`The chart has no account ${BANK_PARENT_ACCOUNT}.`);
  const bankParentId = String(bankParentRow.id);
  const bankLevel = bankParentRow.isGroup
    ? String(accounts.get(BANK_LEDGER_ACCOUNTS[0].number)?.parentAccount ?? '')
    : String(bankParentRow.parentAccount ?? '');
  for (const ledger of BANK_LEDGER_ACCOUNTS)
    await seeder.ensure(
      'account',
      ledger.number,
      {
        name: ledger.name,
        accountNumber: ledger.number,
        accountType: 'bank',
        isGroup: false,
        // Below 112 once it is a group, beside it before.
        parentAccount: bankParentRow.isGroup ? bankParentId : bankLevel,
        accountCurrency: company.defaultCurrency,
      },
      { by: 'accountNumber' },
    );
  if (!dryRun) seeder.reset();
  const ledgers = await seeder.records('account', 'accountNumber');
  const ledgerId = (number: string): string => {
    const row = ledgers.get(number);
    if (!row) throw new Error(`The chart has no account ${number}.`);
    return String(row.id);
  };
  for (const bank of BANKS)
    await seeder.ensure('bank', bank.name, {
      name: bank.name,
      swiftNumber: bank.swift,
      website: bank.website,
    });
  const banks = await seeder.records('bank');
  const bankAccounts = await seeder.records('bankAccount');
  // A ledger account belongs to one bank account only, so a change waits until the target is free of another one.
  const wanted = BANK_ACCOUNTS.map((account) => ({
    account,
    ledger: ledgerId(account.ledger),
  }));
  for (const item of wanted)
    if (!bankAccounts.has(item.account.name))
      await seeder.ensure('bankAccount', item.account.name, {
        name: item.account.name,
        bank: String(banks.get(item.account.bank)!.id),
        companyAccount: item.ledger,
        isCompanyAccount: true,
        isDefaultAccount: item.account.isDefault,
        bankAccountNo: item.account.accountNo,
        branchCode: item.account.branch,
      });
    else seeder.skip('bankAccount');
  if (!dryRun) {
    let pending = wanted.filter(
      (item) =>
        bankAccounts.get(item.account.name)?.companyAccount !== item.ledger &&
        bankAccounts.get(item.account.name)?.id !== undefined,
    );
    while (pending.length) {
      const held = new Map<string, string>();
      for (const row of bankAccounts.values())
        if (typeof row.companyAccount === 'string')
          held.set(row.companyAccount, String(row.id));
      const free = pending.filter((item) => {
        const owner = held.get(item.ledger);
        return (
          !owner || owner === String(bankAccounts.get(item.account.name)!.id)
        );
      });
      if (!free.length)
        throw new Error("The bank accounts hold each other's ledger accounts.");
      for (const item of free) {
        const row = bankAccounts.get(item.account.name)!;
        await seeder.update('bankAccount', String(row.id), {
          companyAccount: item.ledger,
        });
        row.companyAccount = item.ledger;
        seeder.notes.push(
          `Bank account "${item.account.name}" now uses ledger account ${item.account.ledger}.`,
        );
      }
      pending = pending.filter((item) => !free.includes(item));
    }
  }
  const defaultLedger = ledgerId(
    BANK_ACCOUNTS.find((account) => account.isDefault)!.ledger,
  );
  const currentCompany = await accounting.company();
  if (
    !dryRun &&
    (!currentCompany.defaultBankAccount ||
      currentCompany.defaultBankAccount === bankParentId)
  ) {
    await accounting.updateCompany(userId, {
      defaultBankAccount: defaultLedger,
    });
    seeder.notes.push(
      `The company's default bank account is now ledger account ${BANK_ACCOUNTS.find((account) => account.isDefault)!.ledger}.`,
    );
  }
  for (const mode of MODES_OF_PAYMENT) {
    const target = ledgerId(mode.ledger);
    const existing = (await seeder.records('modeOfPayment')).get(mode.name);
    if (!existing || dryRun)
      await seeder.ensure(
        'modeOfPayment',
        mode.name,
        { name: mode.name, modeType: mode.modeType },
        { lines: { accounts: [{ values: { defaultAccount: target } }] } },
      );
    else {
      seeder.skip('modeOfPayment');
      const record = await seeder.read('modeOfPayment', String(existing.id));
      const rows = (record.lines as Record<string, Row[]> | undefined)
        ?.accounts;
      if (rows?.[0]?.defaultAccount !== target) {
        await seeder.update(
          'modeOfPayment',
          String(existing.id),
          {},
          { accounts: [{ values: { defaultAccount: target } }] },
        );
        seeder.notes.push(
          `Mode of payment "${mode.name}" now uses ledger account ${mode.ledger}.`,
        );
      }
    }
  }
  if (!dryRun) {
    // Names follow the data (1121 was the Techcombank account before the numbers were put in order).
    for (const ledger of BANK_LEDGER_ACCOUNTS) {
      const row = ledgers.get(ledger.number)!;
      if (row.name !== ledger.name) {
        await seeder.update('account', String(row.id), { name: ledger.name });
        seeder.notes.push(
          `Account ${ledger.number} renamed to "${ledger.name}".`,
        );
      }
    }
    if (!bankParentRow.isGroup) {
      await seeder.update('account', bankParentId, {
        isGroup: true,
        accountType: null,
      });
      seeder.notes.push(`Account ${BANK_PARENT_ACCOUNT} is now a group.`);
    }
    for (const ledger of BANK_LEDGER_ACCOUNTS) {
      const row = ledgers.get(ledger.number)!;
      if (row.parentAccount !== bankParentId) {
        await seeder.update('account', String(row.id), {
          parentAccount: bankParentId,
        });
        seeder.notes.push(
          `Account ${ledger.number} moved below ${BANK_PARENT_ACCOUNT}.`,
        );
      }
    }
  } else if (!bankParentRow.isGroup)
    seeder.notes.push(`Account ${BANK_PARENT_ACCOUNT} would become a group.`);
  seeder.reset();

  // Payment terms and templates.
  for (const term of PAYMENT_TERMS)
    await seeder.ensure('paymentTerm', term.name, {
      name: term.name,
      invoicePortion: term.portion,
      dueDateBasedOn: term.basedOn,
      creditDays: term.days ?? 0,
      creditMonths: term.months ?? 0,
      ...(term.discount
        ? {
            discountType: 'percentage',
            discount: term.discount.percent,
            discountValidityBasedOn: 'daysAfterInvoiceDate',
            discountValidity: term.discount.days,
          }
        : {}),
    });
  const terms = await seeder.records('paymentTerm');
  for (const template of PAYMENT_TERMS_TEMPLATES)
    await seeder.ensure(
      'paymentTermsTemplate',
      template.name,
      { name: template.name },
      {
        lines: {
          terms: template.terms.map((name) => ({
            values: { paymentTerm: String(terms.get(name)!.id) },
          })),
        },
      },
    );
  const templates = await seeder.records('paymentTermsTemplate');
  const templateId = (name: string): string => String(templates.get(name)!.id);

  // Catalog trees, then units, items and price lists, which the customers' price lists name.
  const customerGroups = await seeder.tree(
    'customerGroup',
    'parentCustomerGroup',
    'Tất cả nhóm khách hàng',
    CUSTOMER_GROUP_TREE,
  );
  const territories = await seeder.tree(
    'territory',
    'parentTerritory',
    'Tất cả khu vực',
    TERRITORY_TREE,
  );
  const supplierGroups = await seeder.tree(
    'supplierGroup',
    'parentSupplierGroup',
    'Tất cả nhóm nhà cung cấp',
    SUPPLIER_GROUP_TREE,
  );
  const itemGroups = await seeder.tree(
    'itemGroup',
    'parentItemGroup',
    'Tất cả nhóm hàng',
    ITEM_GROUP_TREE,
  );
  for (const unit of UNITS_OF_MEASURE)
    await seeder.ensure('uom', unit.name, {
      name: unit.name,
      wholeNumber: unit.wholeNumber,
    });
  const uoms = await seeder.records('uom');
  const taxTemplates = await seeder.records('itemTaxTemplate');

  const itemIds = new Map<string, string>();
  for (const item of ITEMS) {
    const lines: Record<string, { values: Row }[]> = {
      itemDefaults: [
        {
          values: {
            incomeAccount: accountId(SAMPLE_ACCOUNTS.income),
            expenseAccount: accountId(
              item.kind === 'goods'
                ? SAMPLE_ACCOUNTS.costOfGoods
                : SAMPLE_ACCOUNTS.serviceExpense,
            ),
            ...(sellingCenter ? { sellingCostCenter: sellingCenter } : {}),
            ...(buyingCenter ? { buyingCostCenter: buyingCenter } : {}),
          },
        },
      ],
    };
    if (item.tax) {
      const template = taxTemplates.get(ITEM_TAX_TEMPLATE_NAMES[item.tax]);
      if (template)
        lines.taxes = [{ values: { itemTaxTemplate: String(template.id) } }];
    }
    itemIds.set(
      item.name,
      await seeder.ensure(
        'item',
        item.name,
        {
          name: item.name,
          itemGroup: itemGroups.get(item.group),
          uom: String(uoms.get(item.uom)!.id),
          itemType: item.kind,
          standardPrice: item.price,
          isSalesItem: true,
          isPurchaseItem: item.kind === 'goods',
        },
        { lines },
      ),
    );
  }

  for (const list of PRICE_LISTS) {
    const rows = ITEMS.flatMap((item, index) => {
      if (list.skipEvery && index % list.skipEvery === list.skipEvery - 1)
        return [];
      // A buying list prices what is bought: goods only.
      if (list.buying && item.kind !== 'goods') return [];
      return [
        {
          values: {
            item: itemIds.get(item.name),
            price: roundTo(
              item.price * list.factor,
              item.price >= 10_000 ? 1_000 : 100,
            ),
          },
        },
      ];
    });
    await seeder.ensure(
      'priceList',
      list.name,
      { name: list.name, selling: list.selling, buying: list.buying },
      { lines: { items: rows } },
    );
  }
  const priceLists = await seeder.records('priceList');

  const receivable = accountId(SAMPLE_ACCOUNTS.receivable);
  const payable = accountId(SAMPLE_ACCOUNTS.payable);

  for (const customer of CUSTOMERS) {
    const territory = customer.territory;
    const isCompany = customer.type !== 'individual';
    const wholesale = ['Đại lý cấp 1', 'Đại lý cấp 2'].includes(customer.group);
    const priceList = priceLists.get(
      wholesale ? 'Bảng giá bán sỉ' : 'Bảng giá bán lẻ',
    );
    const lines: Record<string, { values: Row }[]> = {};
    if (customer.ownReceivable)
      lines.accounts = [{ values: { account: receivable } }];
    if (customer.creditLimit)
      lines.creditLimits = [{ values: { creditLimit: customer.creditLimit } }];
    await seeder.ensure(
      'customer',
      customer.name,
      {
        name: customer.name,
        customerType: customer.type,
        customerGroup: customerGroups.get(customer.group),
        territory: territories.get(territory),
        paymentTerms: templateId(customer.terms),
        ...(priceList ? { defaultPriceList: String(priceList.id) } : {}),
        ...(isCompany ? { taxId: sampleTaxId(customer.name) } : {}),
        address: `${customer.street}, ${territory}`,
        contactName: customer.contact,
        phone: samplePhone(customer.name),
        email: sampleEmail(customer.name),
      },
      { lines },
    );
  }

  const buyingList = priceLists.get('Bảng giá mua');
  for (const supplier of SUPPLIERS) {
    const lines: Record<string, { values: Row }[]> = {};
    if (supplier.ownPayable)
      lines.accounts = [{ values: { account: payable } }];
    await seeder.ensure(
      'supplier',
      supplier.name,
      {
        name: supplier.name,
        supplierType: supplier.type,
        supplierGroup: supplierGroups.get(supplier.group),
        taxId: sampleTaxId(supplier.name),
        paymentTerms: templateId(supplier.terms),
        ...(buyingList ? { defaultPriceList: String(buyingList.id) } : {}),
        ...(supplier.onHold ? { onHold: true, holdType: 'all' } : {}),
      },
      { lines },
    );
  }

  // Journal entries: the opening balances of cash and bank through the temporary opening account, and one approved expense.
  const centerOf = { selling: sellingCenter, buying: buyingCenter };
  for (const entry of JOURNAL_ENTRIES)
    await seeder.ensureJournal(
      entry.remark,
      {
        voucherType: entry.voucherType,
        postingDate: entry.postingDate,
        ...(entry.chequeNo ? { chequeNo: entry.chequeNo } : {}),
        ...(entry.chequeDate ? { chequeDate: entry.chequeDate } : {}),
      },
      entry.lines.map((line) => ({
        values: {
          account: ledgerId(line.account),
          debitInAccountCurrency: line.debit ?? 0,
          creditInAccountCurrency: line.credit ?? 0,
          ...(line.cost && centerOf[line.cost]
            ? { costCenter: centerOf[line.cost] }
            : {}),
        },
      })),
    );

  // Sales and purchase invoices (approved ones post), one return, and a journal entry that receives part of one invoice.
  const customers = await seeder.records('customer');
  const suppliers = await seeder.records('supplier');
  const items = await seeder.records('item');
  const salesVat = (await seeder.records('salesTaxesAndChargesTemplate')).get(
    'Thuế GTGT 10%',
  );
  const purchaseVat = (
    await seeder.records('purchaseTaxesAndChargesTemplate')
  ).get('Thuế GTGT được khấu trừ 10%');
  const made = new Map<string, string>();
  const cash = ledgerId('111');
  for (const invoice of INVOICES) {
    const sales = invoice.kind === 'salesInvoice';
    const party = (sales ? customers : suppliers).get(
      partyName(invoice.kind, invoice.party),
    );
    if (!party) {
      seeder.notes.push(
        `Invoice "${invoice.remark}" skipped: the party is missing.`,
      );
      continue;
    }
    const vat = invoice.vat ? (sales ? salesVat : purchaseVat) : undefined;
    const sign = invoice.returnOf ? -1 : 1;
    const against = invoice.returnOf ? made.get(invoice.returnOf) : undefined;
    const rows = invoice.items.map((row) => {
      const item = items.get(itemName(row.item));
      return {
        values: {
          itemCode: String(item?.id),
          qty: sign * row.qty,
          rate: row.rate ?? ITEMS[row.item].price,
        },
      };
    });
    made.set(
      invoice.remark,
      await seeder.ensureInvoice(
        invoice.kind,
        invoice.remark,
        {
          [sales ? 'customer' : 'supplier']: String(party.id),
          postingDate: invoice.postingDate,
          ...(invoice.billDate
            ? {
                billDate: invoice.billDate,
                billNo: `MS-${invoice.remark.slice(-2)}-${invoice.postingDate.slice(5, 7)}`,
              }
            : {}),
          ...(vat ? { taxesAndCharges: String(vat.id) } : {}),
          ...(invoice.additionalDiscountPercentage
            ? {
                additionalDiscountPercentage:
                  invoice.additionalDiscountPercentage,
              }
            : {}),
          ...(invoice.returnOf
            ? { isReturn: true, ...(against ? { returnAgainst: against } : {}) }
            : {}),
          ...(invoice.paidNow ? { isPaid: true, cashBankAccount: cash } : {}),
        },
        rows,
        !invoice.draft,
      ),
    );
  }
  const receiptCustomer = (await seeder.records('customer')).get(
    partyName('salesInvoice', PARTIAL_RECEIPT.party),
  );
  const receiptInvoice = made.get(PARTIAL_RECEIPT.invoice);
  if (receiptCustomer && receiptInvoice)
    await seeder.ensureJournal(
      PARTIAL_RECEIPT.remark,
      { voucherType: 'journalEntry', postingDate: PARTIAL_RECEIPT.postingDate },
      [
        {
          values: {
            account: cash,
            debitInAccountCurrency: PARTIAL_RECEIPT.amount,
            creditInAccountCurrency: 0,
          },
        },
        {
          values: {
            account: ledgerId(SAMPLE_ACCOUNTS.receivable),
            debitInAccountCurrency: 0,
            creditInAccountCurrency: PARTIAL_RECEIPT.amount,
            partyType: 'customer',
            party: String(receiptCustomer.id),
            referenceType: 'salesInvoice',
            referenceName: receiptInvoice,
          },
        },
      ],
    );

  // Payment entries: a receipt in full, an advance not yet taken by any invoice, and a part payment to a supplier.
  for (const payment of PAYMENTS) {
    const receive = payment.kind === 'receive';
    const party = (receive ? customers : suppliers).get(
      partyName(receive ? 'salesInvoice' : 'purchaseInvoice', payment.party),
    );
    const invoiceId = payment.invoice ? made.get(payment.invoice) : undefined;
    if (!party || (payment.invoice && !invoiceId)) {
      seeder.notes.push(
        `Payment "${payment.remark}" skipped: the party or the invoice is missing.`,
      );
      continue;
    }
    // One that exists is left alone; its invoice has nothing owing now, so the amount would come out as zero.
    if ((await seeder.records('paymentEntry', 'remarks')).has(payment.remark)) {
      seeder.skip('paymentEntry');
      continue;
    }
    const type = receive ? 'salesInvoice' : 'purchaseInvoice';
    let amount = payment.amount;
    if (invoiceId && !amount && !invoiceId.startsWith('dry-')) {
      const record = (await seeder.read(type, invoiceId)) as Row;
      amount = Number(record.outstandingAmount ?? 0);
    }
    await seeder.ensurePayment(
      payment.remark,
      {
        paymentType: payment.kind,
        postingDate: payment.postingDate,
        partyType: receive ? 'customer' : 'supplier',
        party: String(party.id),
        paidAmount: amount,
        [receive ? 'paidTo' : 'paidFrom']: cash,
      },
      invoiceId
        ? [
            {
              values: {
                referenceDoctype: type,
                referenceName: invoiceId,
                allocatedAmount: amount,
              },
            },
          ]
        : [],
    );
  }

  // The advance receipt is taken by the customer's overdue invoice (the reconciliation tool, B7b). Only while the receipt still
  // holds the whole amount: one already reconciled (or reconciled further by a person) is left alone.
  const advanceParty = customers.get(
    partyName('salesInvoice', ADVANCE_RECONCILIATION.party),
  );
  const advanceInvoice = made.get(ADVANCE_RECONCILIATION.invoice);
  const advancePayment = (await seeder.records('paymentEntry', 'remarks')).get(
    ADVANCE_RECONCILIATION.payment,
  );
  if (advanceParty && advanceInvoice && advancePayment) {
    const held = Number(
      ((await seeder.read('paymentEntry', String(advancePayment.id))) as Row)
        .unallocatedAmount ?? 0,
    );
    if (
      held >= ADVANCE_RECONCILIATION.amount &&
      !advanceInvoice.startsWith('dry-')
    ) {
      await seeder.reconcile(
        app.container.resolve(reconciliationServiceToken),
        {
          partyType: 'customer',
          party: String(advanceParty.id),
          receivablePayableAccount: ledgerId(SAMPLE_ACCOUNTS.receivable),
          allocations: [
            {
              referenceType: 'paymentEntry',
              referenceName: String(advancePayment.id),
              invoiceType: 'salesInvoice',
              invoiceNumber: advanceInvoice,
              allocatedAmount: ADVANCE_RECONCILIATION.amount,
            },
          ],
        },
      );
      seeder.report.reconciliation ??= { created: 0, existing: 0 };
      seeder.report.reconciliation.created += 1;
    } else seeder.skip('reconciliation');
  }

  // B8: an opening sales invoice and an opening purchase invoice, made through the opening invoice tool (the debt the books start
  // with, against the temporary opening account).
  const openingService = app.container.resolve(openingInvoiceServiceToken);
  for (const opening of OPENING_INVOICES) {
    const sales = opening.kind === 'sales';
    const party = (sales ? customers : suppliers).get(
      partyName(sales ? 'salesInvoice' : 'purchaseInvoice', opening.party),
    );
    if (!party) {
      seeder.notes.push(
        `Opening invoice "${opening.invoiceNumber}" skipped: the party is missing.`,
      );
      continue;
    }
    await seeder.ensureOpeningInvoice(openingService, opening.kind, {
      party: String(party.id),
      invoiceNumber: opening.invoiceNumber,
      outstandingAmount: opening.outstandingAmount,
      postingDate: opening.postingDate,
      ...(opening.dueDate ? { dueDate: opening.dueDate } : {}),
    });
  }
}
