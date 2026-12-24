import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { stockError } from './errors.js';
import { copyToVariants, UPDATE_NOW_MAX, variantJobs } from './variant-queue.js';

/**
 * The attributes and variants of an item (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, part 5; ERPNext `Item Attribute`,
 * item.py `validate_variant_attributes`, controllers/item_variant.py). A template (`hasVariants`) varies by attributes and holds no
 * stock; each variant (`variantOf`) names its template and a value of each attribute. Only "by attribute" is made: "by maker" needs
 * a maker catalog the app does not have (kho-ui-k57.md, "Điều phối đã duyệt"). Hooks read and write through `tx` only.
 */

/** ERPNext refuses a batch of more than this many new variants (item.py `create_variant`, "không tạo quá 500 mặt hàng một lần"). */
export const MAX_VARIANT_COMBINATIONS = 500;

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't';

/** The three boxes of Item Variant Settings, kept with the stock settings. */
export interface VariantSettings {
  readonly doNotUpdateVariants: boolean;
  readonly allowRenameAttributeValue: boolean;
  readonly allowDifferentUom: boolean;
}

export async function readVariantSettings(
  tx: DatabaseConnection,
): Promise<VariantSettings> {
  const row = await tx.query
    .selectFrom('stockSettings')
    .select(['doNotUpdateVariants', 'allowRenameAttributeValue', 'allowDifferentUom'])
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  return {
    doNotUpdateVariants: flag(row?.doNotUpdateVariants),
    allowRenameAttributeValue: flag(row?.allowRenameAttributeValue),
    allowDifferentUom: flag(row?.allowDifferentUom),
  };
}

// ------------------------------------------------------------------------------------------------------------- attributes

export interface AttributeValue {
  readonly value: string;
  readonly abbr: string;
}

export interface AttributeInfo {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly numeric: boolean;
  readonly fromRange: number | null;
  readonly toRange: number | null;
  readonly increment: number | null;
  readonly values: readonly AttributeValue[];
}

const numberOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === ''
    ? null
    : Number(value);

/** The attributes `ids` with their values, in the order asked. */
export async function readAttributes(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, AttributeInfo>> {
  const found = new Map<string, AttributeInfo>();
  if (!ids.length) return found;
  const heads = await tx.query
    .selectFrom('itemAttributes')
    .select(['id', 'name', 'active', 'numericValues', 'fromRange', 'toRange', 'increment'])
    .where('id', 'in', [...ids])
    .execute<Record<string, unknown>>();
  const values = await tx.query
    .selectFrom('itemAttributeValues')
    .select(['documentId', 'attributeValue', 'abbr', 'sort'])
    .where('documentId', 'in', [...ids])
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  for (const head of heads) {
    const id = String(head.id);
    found.set(id, {
      id,
      name: String(head.name),
      active: flag(head.active),
      numeric: flag(head.numericValues),
      fromRange: numberOrNull(head.fromRange),
      toRange: numberOrNull(head.toRange),
      increment: numberOrNull(head.increment),
      values: values
        .filter((row) => row.documentId === id)
        .map((row) => ({
          value: String(row.attributeValue),
          abbr: String(row.abbr),
        })),
    });
  }
  return found;
}

/** The values a numeric attribute offers: from the start to the end by the step, when that is a list a person can pick from. */
export function numericOptions(attribute: AttributeInfo): number[] {
  const { fromRange: from, toRange: to, increment: step } = attribute;
  if (from === null || to === null || step === null || !(step > 0)) return [];
  const count = Math.floor((to - from) / step + 1e-9) + 1;
  if (count < 1 || count > 100) return [];
  return Array.from({ length: count }, (_, at) =>
    Number((from + at * step).toFixed(9)),
  );
}

/** Whether `value` is one the attribute takes (item.py `validate_is_incremental`, `validate_item_attribute_value`). */
export function valueProblem(
  attribute: AttributeInfo,
  value: string,
): 'VALUE' | 'RANGE' | 'STEP' | null {
  if (!attribute.numeric)
    return attribute.values.some((row) => row.value === value) ? null : 'VALUE';
  const number = Number(value);
  if (!value || !Number.isFinite(number)) return 'VALUE';
  const { fromRange: from, toRange: to, increment: step } = attribute;
  if (from !== null && number < from) return 'RANGE';
  if (to !== null && number > to) return 'RANGE';
  if (from !== null && step !== null && step > 0) {
    const steps = (number - from) / step;
    if (Math.abs(steps - Math.round(steps)) > 1e-9) return 'STEP';
  }
  return null;
}

/** The rules of `itemAttribute` (item_attribute.py 43 to 136). */
export function itemAttributeRules(): DocumentRules {
  return {
    beforeUpdate: async ({ tx }, { id, before, values }) => {
      const merged = { ...before, ...values };
      if (flag(before.numericValues) === flag(merged.numericValues)) return;
      const used = await tx.query
        .selectFrom('itemVariantAttributes')
        .select(['id'])
        .where('attribute', '=', id)
        .limit(1)
        .executeTakeFirst<{ id: string }>();
      if (used)
        throw stockError(
          'ACCOUNTING_STOCK_ATTRIBUTE_NUMERIC_LOCKED',
          'The attribute is used by an item: "numeric values" cannot change.',
          'numericValues',
        );
    },
    lines: async ({ tx }, { id, before, values, lines }) => {
      const merged = { ...(before ?? {}), ...values };
      const numeric = flag(merged.numericValues);
      if (numeric) {
        const from = numberOrNull(merged.fromRange);
        const to = numberOrNull(merged.toRange);
        const step = numberOrNull(merged.increment);
        if (from === null)
          throw stockError(
            'ACCOUNTING_STOCK_ATTRIBUTE_RANGE',
            'A numeric attribute needs the start of its range.',
            'fromRange',
          );
        if (to === null || to <= from)
          throw stockError(
            'ACCOUNTING_STOCK_ATTRIBUTE_RANGE',
            'The end of the range must be greater than its start.',
            'toRange',
          );
        if (step === null || !(step > 0))
          throw stockError(
            'ACCOUNTING_STOCK_ATTRIBUTE_RANGE',
            'The step must be greater than 0.',
            'increment',
          );
        // The values table does not apply to a numeric attribute.
        if (lines?.values) lines.values.splice(0, lines.values.length);
        return;
      }
      const rows = lines?.values;
      if (!rows) return;
      const seenValues = new Set<string>();
      const abbrs = new Set<string>();
      for (const [index, row] of rows.entries()) {
        const value = text(row.attributeValue).toLowerCase();
        const abbr = text(row.abbr).toLowerCase();
        if (seenValues.has(value))
          throw stockError(
            'ACCOUNTING_STOCK_ATTRIBUTE_VALUE_TWICE',
            `The value ${text(row.attributeValue)} is entered twice.`,
            `lines.values.${index}.attributeValue`,
          );
        if (abbrs.has(abbr))
          throw stockError(
            'ACCOUNTING_STOCK_ATTRIBUTE_VALUE_TWICE',
            `The abbreviation ${text(row.abbr)} is entered twice.`,
            `lines.values.${index}.abbr`,
          );
        seenValues.add(value);
        abbrs.add(abbr);
      }
      if (!id) return;
      // A value that items use is not removed; it is renamed only where the settings allow, and the items follow.
      const stored = await tx.query
        .selectFrom('itemAttributeValues')
        .select(['attributeValue', 'abbr'])
        .where('documentId', '=', id)
        .execute<{ attributeValue: string; abbr: string }>();
      const settings = await readVariantSettings(tx);
      for (const old of stored) {
        const kept = rows.find(
          (row) =>
            text(row.attributeValue) === old.attributeValue ||
            text(row.abbr) === old.abbr,
        );
        if (kept && text(kept.attributeValue) === old.attributeValue) continue;
        const used = await tx.query
          .selectFrom('itemVariantAttributes')
          .select(['id'])
          .where('attribute', '=', id)
          .where('attributeValue', '=', old.attributeValue)
          .limit(1)
          .executeTakeFirst<{ id: string }>();
        if (!used) continue;
        if (!kept || !settings.allowRenameAttributeValue)
          throw stockError(
            'ACCOUNTING_STOCK_ATTRIBUTE_USED',
            `The value ${old.attributeValue} is used by an item and cannot be removed or renamed.`,
            'lines.values',
            { value: old.attributeValue },
          );
        await tx.query
          .updateTable('itemVariantAttributes')
          .set({ attributeValue: text(kept.attributeValue) })
          .where('attribute', '=', id)
          .where('attributeValue', '=', old.attributeValue)
          .execute();
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- the item

export interface VariantRow {
  readonly attribute?: unknown;
  readonly attributeValue?: unknown;
}

/** What an item's own fields hold for the variant rules: from the merged record. */
export interface VariantItem {
  readonly hasVariants?: unknown;
  readonly variantOf?: unknown;
  readonly uom?: unknown;
}

const keyOf = (rows: readonly VariantRow[]): string =>
  rows
    .map((row) => `${text(row.attribute)}=${text(row.attributeValue)}`)
    .sort()
    .join('|');

async function storedAttributes(
  tx: DatabaseConnection,
  id: string,
): Promise<{ attribute: string; attributeValue: string | null }[]> {
  return tx.query
    .selectFrom('itemVariantAttributes')
    .select(['attribute', 'attributeValue'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<{ attribute: string; attributeValue: string | null }>();
}

/**
 * The variant rules of one item write (item.py 1025 to 1212 `validate_variant_attributes`, `validate_duplicate_variant`,
 * `validate_stock_for_template_must_be_zero`, `cant_change`): `merged` is the record as it will be saved, `rows` the attribute rows it
 * will have (the rows written, else the stored ones).
 */
export async function checkVariantItem(
  tx: DatabaseConnection,
  id: string | undefined,
  merged: VariantItem,
  before: Record<string, unknown> | undefined,
  written: readonly VariantRow[] | undefined,
): Promise<void> {
  const template = flag(merged.hasVariants);
  const parent = text(merged.variantOf);
  const wasTemplate = flag(before?.hasVariants);
  const wasParent = text(before?.variantOf);
  if (!template && !parent && !wasTemplate && !wasParent) return;
  const rows = written ?? (id ? await storedAttributes(tx, id) : []);
  if (template && parent)
    throw stockError(
      'ACCOUNTING_STOCK_VARIANT_TEMPLATE',
      'A variant cannot have variants of its own.',
      'hasVariants',
    );
  // What cannot change once there are variants (item.py 1094 to 1120).
  if (id && before) {
    if (wasTemplate !== template || wasParent !== parent) {
      const variants = await tx.query
        .selectFrom('items')
        .select(['id'])
        .where('variantOf', '=', id)
        .limit(1)
        .executeTakeFirst<{ id: string }>();
      if (wasParent !== parent && wasParent)
        throw stockError(
          'ACCOUNTING_STOCK_VARIANT_LOCKED',
          'A variant keeps the template it was made from.',
          'variantOf',
        );
      if (wasTemplate !== template && variants)
        throw stockError(
          'ACCOUNTING_STOCK_VARIANT_LOCKED',
          'An item that has variants stays a template.',
          'hasVariants',
        );
    }
    if (wasTemplate && template && written) {
      const kept = new Set(written.map((row) => text(row.attribute)));
      const stored = await storedAttributes(tx, id);
      const dropped = stored.filter((row) => !kept.has(row.attribute));
      if (dropped.length) {
        const variants = await tx.query
          .selectFrom('items')
          .select(['id'])
          .where('variantOf', '=', id)
          .limit(1)
          .executeTakeFirst<{ id: string }>();
        if (variants)
          throw stockError(
            'ACCOUNTING_STOCK_VARIANT_LOCKED',
            'The template has variants: an attribute they use cannot be taken out.',
            'lines.variantAttributes',
          );
      }
    }
    if (wasParent && written && keyOf(written) !== keyOf(await storedAttributes(tx, id))) {
      const moved = await tx.query
        .selectFrom('stockLedgerEntries')
        .select(['id'])
        .where('itemCode', '=', id)
        .limit(1)
        .executeTakeFirst<{ id: string }>();
      if (moved)
        throw stockError(
          'ACCOUNTING_STOCK_VARIANT_LOCKED',
          'The variant has stock entries: its attributes cannot change.',
          'lines.variantAttributes',
        );
    }
  }
  if (template) {
    if (!rows.length)
      throw stockError(
        'ACCOUNTING_STOCK_VARIANT_ATTRIBUTES_REQUIRED',
        'A template needs at least one attribute.',
        'lines.variantAttributes',
      );
    return;
  }
  if (!parent) return;
  const head = await tx.query
    .selectFrom('items')
    .select(['id', 'hasVariants', 'uom'])
    .where('id', '=', parent)
    .executeTakeFirst<Record<string, unknown>>();
  if (!head || !flag(head.hasVariants))
    throw stockError(
      'ACCOUNTING_STOCK_VARIANT_TEMPLATE',
      'The template of a variant must be an item that has variants.',
      'variantOf',
    );
  if (!rows.length || rows.every((row) => !text(row.attributeValue)))
    throw stockError(
      'ACCOUNTING_STOCK_VARIANT_ATTRIBUTES_REQUIRED',
      'A variant needs at least one attribute.',
      'lines.variantAttributes',
    );
  const allowed = new Set(
    (await storedAttributes(tx, parent)).map((row) => row.attribute),
  );
  const attributes = await readAttributes(
    tx,
    rows.map((row) => text(row.attribute)).filter(Boolean),
  );
  for (const [index, row] of rows.entries()) {
    const attribute = text(row.attribute);
    const at = `lines.variantAttributes.${index}`;
    if (!allowed.has(attribute))
      throw stockError(
        'ACCOUNTING_STOCK_VARIANT_NOT_IN_TEMPLATE',
        'The template does not vary by this attribute.',
        `${at}.attribute`,
      );
    const info = attributes.get(attribute);
    const value = text(row.attributeValue);
    if (!info || !value)
      throw stockError(
        'ACCOUNTING_STOCK_VARIANT_VALUE',
        'Pick a value for every attribute of the variant.',
        `${at}.attributeValue`,
        { attribute: info?.name ?? attribute, value: value ?? '—' },
      );
    const problem = valueProblem(info, value);
    if (problem)
      throw stockError(
        problem === 'RANGE'
          ? 'ACCOUNTING_STOCK_VARIANT_RANGE'
          : problem === 'STEP'
            ? 'ACCOUNTING_STOCK_VARIANT_STEP'
            : 'ACCOUNTING_STOCK_VARIANT_VALUE',
        `${info.name}: ${value} is not a value the attribute takes.`,
        `${at}.attributeValue`,
        { attribute: info.name, value },
      );
  }
  // One variant for one set of values (item.py 1188 to 1212).
  const key = keyOf(rows);
  const siblings = await tx.query
    .selectFrom('items')
    .select(['id', 'code'])
    .where('variantOf', '=', parent)
    .execute<{ id: string; code: string | null }>();
  for (const sibling of siblings) {
    if (sibling.id === id) continue;
    if (keyOf(await storedAttributes(tx, sibling.id)) === key)
      throw stockError(
        'ACCOUNTING_STOCK_VARIANT_SAME',
        `The variant ${sibling.code ?? sibling.id} already has the same attributes.`,
        'lines.variantAttributes',
        { item: sibling.code ?? sibling.id },
      );
  }
  const settings = await readVariantSettings(tx);
  if (!settings.allowDifferentUom && text(merged.uom) !== text(head.uom))
    throw stockError(
      'ACCOUNTING_STOCK_VARIANT_UOM',
      'The unit of a variant is the unit of its template.',
      'uom',
    );
}

/** The header fields a template does not hand to its variants (item.py `copy_attributes_to_variant`). */
export const NOT_COPIED_TO_VARIANTS: ReadonlySet<string> = new Set([
  'name',
  'code',
  'hasVariants',
  'variantOf',
  'variantBasedOn',
  // An item has no valuation method of its own (owner 2026-12-20); an older template's is never handed on.
  'valuationMethod',
  'valuationRate',
  'standardPrice',
]);

/**
 * "Sửa mẫu → cập nhật biến thể" (item.py `update_variants`): what a save of the template changed in its own fields goes to its
 * variants, unless Item Variant Settings says not to. The unit goes only when variants may differ in it no more than they do.
 */
export async function updateVariants(
  tx: DatabaseConnection,
  id: string,
  before: Readonly<Record<string, unknown>>,
  values: Readonly<Record<string, unknown>>,
): Promise<void> {
  if (!flag(before.hasVariants) && !flag(values.hasVariants)) return;
  const settings = await readVariantSettings(tx);
  if (settings.doNotUpdateVariants) return;
  const changed: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(values)) {
    if (NOT_COPIED_TO_VARIANTS.has(name)) continue;
    if (name === 'uom' && settings.allowDifferentUom) continue;
    if (JSON.stringify(before[name] ?? null) === JSON.stringify(value ?? null))
      continue;
    changed[name] = value;
  }
  if (!Object.keys(changed).length) return;
  // Up to UPDATE_NOW_MAX variants change with the save; more are changed by a job that starts once the save is committed.
  const queue = variantJobs();
  if (queue) {
    const counted = await tx.query
      .selectFrom('items')
      .select(['id'])
      .where('variantOf', '=', id)
      .limit(UPDATE_NOW_MAX + 1)
      .execute<{ id: string }>();
    if (counted.length > UPDATE_NOW_MAX) {
      tx.afterCommit(() =>
        queue.enqueue({ kind: 'update', templateId: id, changed }),
      );
      return;
    }
  }
  await copyToVariants(tx, id, changed);
}

// ---------------------------------------------------------------------------------------------------------------- combinations

/** A value of each attribute, by attribute id. */
export type Combination = Readonly<Record<string, string>>;

/** Every way to take one value of each attribute (controllers/item_variant.py `generate_keyed_value_combinations`). */
export function combinationsOf(
  selected: Readonly<Record<string, readonly string[]>>,
  order: readonly string[],
): Combination[] {
  let result: Record<string, string>[] = [{}];
  for (const attribute of order) {
    const chosen = selected[attribute] ?? [];
    if (!chosen.length) continue;
    result = result.flatMap((base) =>
      chosen.map((value) => ({ ...base, [attribute]: value })),
    );
  }
  return result.filter((one) => Object.keys(one).length > 0);
}

export const combinationKey = (combination: Combination): string =>
  Object.entries(combination)
    .map(([attribute, value]) => `${attribute}=${value}`)
    .sort()
    .join('|');
