import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { AccountingError } from './errors.js';
import { dateText, flag, merged, otherRowHas, text } from './records.js';
import type { TaxType } from './tax-types.js';

/**
 * The tax category and the tax rule (docs/design/accounting-fields/gd2-so-ky-chieu.md 4; ERPNext `tax_category.json`, `tax_rule.py`,
 * `party.py` `set_taxes` and `get_address_tax_category`). The rules of the two catalogs are {@link taxCategoryRules} and
 * {@link taxRuleRules}; the choice of a template is {@link getTaxTemplate}, which a form asks when the party, the tax category or the
 * date changes (`GET /api/accounting/taxTemplate`).
 */

type Row = Record<string, unknown>;

const CATEGORY_TABLE = 'taxCategories';
const RULE_TABLE = 'taxRules';
const SALES_TEMPLATE_TABLE = 'salesTaxesAndChargesTemplates';
const PURCHASE_TEMPLATE_TABLE = 'purchaseTaxesAndChargesTemplates';

/** `autoname = field:title`: the title is the key, so it is unique. */
export function taxCategoryRules(): DocumentRules {
  const reason = 'ACCOUNTING_TAX_CATEGORY_NAME_TAKEN';
  const free = async (
    tx: DatabaseConnection,
    name: string | null,
    exceptId: string | undefined,
  ): Promise<void> => {
    if (name && (await otherRowHas(tx, CATEGORY_TABLE, { name }, exceptId)))
      throw new AccountingError(
        reason,
        `The tax category ${name} already exists.`,
        'name',
      );
  };
  return {
    beforeCreate: async ({ tx }, values) =>
      free(tx, text(values.name), undefined),
    beforeUpdate: async ({ tx }, { id, values }) => {
      if ('name' in values) await free(tx, text(values.name), id);
    },
  };
}

/** The conditions `validate_filters` compares: a rule conflicts with another that has all of them the same. */
const SALES_ONLY = ['purchaseTaxTemplate', 'supplier', 'supplierGroup'] as const;
const PURCHASE_ONLY = ['salesTaxTemplate', 'customer', 'customerGroup'] as const;
const SAME_AS = [
  'taxType',
  'customer',
  'customerGroup',
  'supplier',
  'supplierGroup',
  'item',
  'itemGroup',
  'taxCategory',
] as const;

/**
 * `validate` (tax_rule.py 69 to 141): (1) a sales rule drops what is the purchase side, and a customer wins over a customer group
 * (the same for a supplier), and one template is needed; (2) the dates; (3) no other rule has the same conditions over dates that
 * overlap, with the same priority. The comparison reads `None` and "" as the same, as `IfNull(column, "") == cstr(value)` does.
 *
 * Two deviations, both forced: a turned-off record is not looked at (ERPNext has no such state, a turned-off rule is never chosen
 * either), and the rule found "first" is the oldest, where ERPNext takes whichever row the database returns.
 */
export function taxRuleRules(): DocumentRules {
  const check = async (
    tx: DatabaseConnection,
    values: Row,
    exceptId: string | undefined,
  ): Promise<void> => {
    if (!text(values.taxType)) values.taxType = 'sales';
    if (values.priority === undefined || values.priority === null)
      values.priority = 1;
    // `validate_tax_template`.
    const sales = values.taxType === 'sales';
    for (const name of sales ? SALES_ONLY : PURCHASE_ONLY) values[name] = null;
    if (sales && text(values.customer)) values.customerGroup = null;
    if (!sales && text(values.supplier)) values.supplierGroup = null;
    if (!text(values.salesTaxTemplate) && !text(values.purchaseTaxTemplate))
      throw new AccountingError(
        'ACCOUNTING_TAX_RULE_TEMPLATE_REQUIRED',
        'Tax Template is mandatory.',
        sales ? 'salesTaxTemplate' : 'purchaseTaxTemplate',
      );
    // `validate_from_to_dates`.
    const from = dateText(values.fromDate);
    const to = dateText(values.toDate);
    if (from && to && from > to)
      throw new AccountingError(
        'ACCOUNTING_TAX_RULE_DATES',
        'To Date cannot be before From Date.',
        'toDate',
        { fromDate: from, toDate: to },
      );
    // `validate_filters`.
    const others = (
      await tx.query
        .selectFrom(RULE_TABLE)
        .select(['id', 'code', 'priority', 'fromDate', 'toDate', ...SAME_AS])
        .where('active', '=', true)
        .orderBy('createdAt')
        .orderBy('id')
        .execute<Row>()
    ).filter((rule) => String(rule.id) !== exceptId);
    const same = others.filter((rule) =>
      SAME_AS.every((name) => (text(rule[name]) ?? '') === (text(values[name]) ?? '')),
    );
    const overlapping = same.filter((rule) => {
      const ruleFrom = dateText(rule.fromDate);
      const ruleTo = dateText(rule.toDate);
      if (from && to)
        return (
          (ruleFrom !== null && ruleFrom > from && ruleFrom < to) ||
          (ruleTo !== null && ruleTo > from && ruleTo < to) ||
          (ruleFrom !== null && ruleTo !== null && from > ruleFrom && from < ruleTo) ||
          (ruleFrom === from && ruleTo === to)
        );
      if (from) return ruleTo !== null && ruleTo > from;
      if (to) return ruleFrom !== null && ruleFrom < to;
      return true;
    });
    const found = overlapping[0];
    if (found && Number(found.priority) === Number(values.priority))
      throw new AccountingError(
        'ACCOUNTING_TAX_RULE_CONFLICT',
        `Tax Rule Conflicts with ${text(found.code) ?? String(found.id)}`,
        undefined,
        { rule: String(found.id), code: text(found.code) },
      );
  };
  return {
    beforeCreate: async ({ tx }, values) => {
      await check(tx, values, undefined);
      // ERPNext names a rule by its number; here the number is the record's code and the name a label that is not a key.
      values.name ??= `ACC-TAX-RULE-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    },
    beforeUpdate: async ({ tx }, { id, before, values }) => {
      const next = merged(before, values);
      await check(tx, next, id);
      // The clean-up of `validate_tax_template` goes to the row, not only to the check.
      for (const name of [
        'taxType',
        'priority',
        'purchaseTaxTemplate',
        'salesTaxTemplate',
        'supplier',
        'supplierGroup',
        'customer',
        'customerGroup',
      ])
        if (next[name] !== before[name]) values[name] = next[name];
    },
  };
}

/**
 * `validate_for_tax_category` (sales_taxes_and_charges_template.py 85 to 102, and the purchase template, which shares it): of the
 * templates that are not disabled, only one has a tax category.
 */
export async function assertTemplateCategoryFree(
  tx: DatabaseConnection,
  kind: 'sales' | 'purchase',
  record: Row,
  exceptId: string | undefined,
): Promise<void> {
  const category = text(record.taxCategory);
  if (!category || record.active === false) return;
  const table = kind === 'sales' ? SALES_TEMPLATE_TABLE : PURCHASE_TEMPLATE_TABLE;
  let query = tx.query
    .selectFrom(table)
    .select(['id'])
    .where('taxCategory', '=', category)
    .where('active', '=', true);
  if (exceptId) query = query.where('id', '!=', exceptId);
  if (await query.executeTakeFirst<Row>())
    throw new AccountingError(
      'ACCOUNTING_TAX_TEMPLATE_CATEGORY_USED',
      `A template with tax category ${category} already exists. Only one template is allowed with each tax category.`,
      'taxCategory',
      { taxCategory: category },
    );
}

// ---------------------------------------------------------------------------------------------------------------- the choice

export interface TaxTemplateQuery {
  readonly type: TaxType;
  /** The customer or supplier, as `set_taxes` names it; a key that is absent is not filtered (`args` of `get_tax_template`). */
  readonly party?: string | null;
  readonly partyGroup?: string | null;
  /** The tax category of the voucher (or of the party, when the voucher has none); "" means none, which is a value too. */
  readonly taxCategory?: string | null;
  /** The voucher's date; without it only the rules with no dates apply. */
  readonly postingDate?: string | null;
}

export interface TaxTemplateChoice {
  /** The id of the taxes and charges template, or null: no rule, or the template is turned off (no second rule is tried). */
  readonly template: string | null;
  /** The rule that decided, with the keys it matched. */
  readonly rule: string | null;
  readonly keysMatched: number;
}

/** The group and every group above it, `get_parent_customer_groups` / `get_parent_supplier_groups` (the group's own `lft`, `rgt`). */
async function groupAndAncestors(
  tx: DatabaseConnection,
  table: 'customerGroups' | 'supplierGroups',
  group: string,
): Promise<string[]> {
  const node = await tx.query
    .selectFrom(table)
    .select(['lft', 'rgt'])
    .where('id', '=', group)
    .executeTakeFirst<Row>();
  if (!node) return [group];
  const rows = await tx.query
    .selectFrom(table)
    .select(['id'])
    .where('lft', '<=', Number(node.lft))
    .where('rgt', '>=', Number(node.rgt))
    .execute<Row>();
  return rows.map((row) => String(row.id));
}

/**
 * `get_tax_template` (tax_rule.py 207 to 275) as `set_taxes` (party.py 842 to 888) calls it. Each key of the call filters the rules to
 * those that have the same value or none; a key that is not in the call does not filter (so a rule with an item, an item group or a
 * customer group applies to a call that names none, as in ERPNext). The tax category is compared exactly, "" with "": a rule with no
 * category is for a voucher with none, and a rule with one is for that one. The rule that matched the most keys wins, then the
 * priority, then the oldest.
 *
 * ERPNext's `tax_type` and `company` keys count one each for every rule, so they do not change the order and are not counted here.
 */
export async function getTaxTemplate(
  tx: DatabaseConnection,
  query: TaxTemplateQuery,
): Promise<TaxTemplateChoice> {
  const none: TaxTemplateChoice = { template: null, rule: null, keysMatched: 0 };
  const partyColumn = query.type === 'sales' ? 'customer' : 'supplier';
  const groupColumn = query.type === 'sales' ? 'customerGroup' : 'supplierGroup';
  const groupTable = query.type === 'sales' ? 'customerGroups' : 'supplierGroups';
  const date = dateText(query.postingDate);
  const category = text(query.taxCategory) ?? '';
  const party = text(query.party);
  const group = text(query.partyGroup);
  const rows = await tx.query
    .selectFrom(RULE_TABLE)
    .selectAll()
    .where('active', '=', true)
    .where('taxType', '=', query.type)
    .orderBy('createdAt')
    .orderBy('id')
    .execute<Row>();
  const ancestors = group ? await groupAndAncestors(tx, groupTable, group) : [];
  const matching = rows.filter((rule) => {
    const from = dateText(rule.fromDate);
    const to = dateText(rule.toDate);
    // Without a date only the rules with no dates apply.
    if (date ? (from && from > date) || (to && to < date) : from || to)
      return false;
    if ((text(rule.taxCategory) ?? '') !== category) return false;
    // A key with no value filters to the rules that name none (`IfNull(column, "") in ("", value or "")`).
    const partyValue = text(rule[partyColumn]) ?? '';
    if (partyValue !== '' && partyValue !== (party ?? '')) return false;
    if (group) {
      const groupValue = text(rule[groupColumn]) ?? '';
      if (groupValue !== '' && !ancestors.includes(groupValue)) return false;
    }
    return true;
  });
  const ranked = matching
    .map((rule) => ({
      rule,
      keys:
        (text(rule[partyColumn]) ? 1 : 0) +
        (text(rule.taxCategory) ? 1 : 0) +
        (group && text(rule[groupColumn]) ? 1 : 0),
    }))
    .sort(
      (a, b) =>
        b.keys - a.keys || Number(b.rule.priority) - Number(a.rule.priority),
    );
  const best = ranked[0];
  if (!best) return none;
  const template = text(
    query.type === 'sales'
      ? best.rule.salesTaxTemplate
      : best.rule.purchaseTaxTemplate,
  );
  const result: TaxTemplateChoice = {
    template: null,
    rule: String(best.rule.id),
    keysMatched: best.keys,
  };
  if (!template) return result;
  const record = await tx.query
    .selectFrom(query.type === 'sales' ? SALES_TEMPLATE_TABLE : PURCHASE_TEMPLATE_TABLE)
    .select(['id', 'active'])
    .where('id', '=', template)
    .executeTakeFirst<Row>();
  // A disabled template gives nothing: the second rule is not tried (`frappe.db.get_value(doctype, tax_template, "disabled") == 1`).
  return record && flag(record.active) ? { ...result, template } : result;
}

/** The tax category of a party (`get_address_tax_category` without an address: the party's own). */
export async function partyTaxCategory(
  tx: DatabaseConnection,
  type: TaxType,
  id: string,
): Promise<{ readonly found: boolean; readonly taxCategory: string | null; readonly group: string | null }> {
  const row = await tx.query
    .selectFrom(type === 'sales' ? 'customers' : 'suppliers')
    .select(
      type === 'sales'
        ? ['taxCategory', 'customerGroup']
        : ['taxCategory', 'supplierGroup'],
    )
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return { found: false, taxCategory: null, group: null };
  return {
    found: true,
    taxCategory: text(row.taxCategory),
    group: text(type === 'sales' ? row.customerGroup : row.supplierGroup),
  };
}

