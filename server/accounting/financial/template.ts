import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { catalog, choice, field } from '../../catalogs/types.js';
import {
  defineDocumentType,
  type DocumentType,
} from '../../documents/registry.js';
import type { DocumentRules } from '../../documents/rules.js';
import { normalizeSearch } from '../../documents/search.js';
import { AccountingError, type AccountingErrorReason } from '../errors.js';
import { text } from '../records.js';
import { ACCOUNTING_SUBSYSTEM } from '../types.js';
import type { SourceRegistry } from './sources.js';
import {
  BALANCE_TYPES,
  COLUMN_LAYOUTS,
  COMPARE_WITH,
  DATA_SOURCES,
  NEGATIVE_STYLES,
  REPORT_TYPES,
  VALUE_TYPES,
  type TemplateRowSeed,
} from './template-types.js';
import { TT99_CATEGORIES } from './tt99-categories.js';
import { GROSS_NET_TEMPLATE } from './gross-net-template.js';
import { TT99_TEMPLATES } from './tt99-templates.js';
import { validateRows } from './validate.js';

/**
 * The two catalogs of the report templates (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 6.1 to 6.3; tables in
 * `database/main/migrations/202611292200_accounting_financial_reports.ts`) and what loads the TT99 set into a company.
 *
 * - `accountCategory` (`account_category`): its `name` is `account_category_name`. Renaming it renames what names it (accounts and
 *   the filters of template rows), as ERPNext's `after_rename` does (`FormulaFieldUpdater`, financial_report_engine.py:973).
 * - `financialReportTemplate` (`financial_report_template`) with its `rows` (`financial_report_row`). Saving checks the rows with the
 *   validator of `validate.ts`. ERPNext's `disabled` is `active` the other way round. `module` (export of the template to a file in
 *   developer mode) is not made.
 */
export const ACCOUNT_CATEGORY_TYPE = 'accountCategory';
export const ACCOUNT_CATEGORY_COLLECTION = 'accountCategories';
export const TEMPLATE_TYPE = 'financialReportTemplate';
export const TEMPLATE_COLLECTION = 'financialReportTemplates';
export const TEMPLATE_ROWS = 'rows';

/** The names of the TT99 templates (statutory statements). */
export const STATUTORY_TEMPLATE_NAMES: ReadonlySet<string> = new Set(
  TT99_TEMPLATES.map((template) => template.templateName),
);

export function statutoryTemplateName(
  report: 'b01' | 'b02' | 'b03',
  method: 'indirect' | 'direct',
): string {
  const key =
    report === 'b03'
      ? method === 'direct'
        ? 'B03D'
        : 'B03I'
      : report.toUpperCase();
  const found = TT99_TEMPLATES.find((template) => template.key === key);
  return found ? found.templateName : key;
}
const ROOT_KEYS = ['asset', 'liability', 'equity', 'income', 'expense'];

const T = 'accounting.financialReport';
const own = (
  name: string,
  definition: Parameters<typeof field>[1],
): ReturnType<typeof field> => ({
  ...definition,
  title: `${T}.fields.${name}`,
});
const pick = (
  key: string,
  values: readonly string[],
  options: { default?: string; required?: boolean } = {},
): ReturnType<typeof choice> => ({
  ...choice(key, values, options),
  title: `${T}.fields.${key}`,
  options: values.map((value) => ({
    value,
    title: `${T}.options.${key}.${value}`,
  })),
});

const categoryDeclared = catalog(
  ACCOUNT_CATEGORY_TYPE,
  ACCOUNT_CATEGORY_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  'NTK',
  {
    description: own('description', { type: 'text' }),
    rootType: pick('rootType', ROOT_KEYS, { required: false }),
  },
);
export const ACCOUNT_CATEGORY_DECLARED: DocumentType =
  defineDocumentType(categoryDeclared);

const templateDeclared = catalog(
  TEMPLATE_TYPE,
  TEMPLATE_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  'KBC',
  {
    reportType: pick('reportType', REPORT_TYPES),
    columnLayout: pick('columnLayout', COLUMN_LAYOUTS, { default: 'period' }),
    compareDefault: pick('compareDefault', COMPARE_WITH, { required: false }),
    negativeStyle: pick('negativeStyle', NEGATIVE_STYLES, { default: 'minus' }),
  },
  [
    {
      key: TEMPLATE_ROWS,
      collection: 'financialReportRows',
      title: `${T}.lines.rows`,
      fields: {
        referenceCode: own('referenceCode', { type: 'string', maxLength: 140 }),
        displayName: own('displayName', { type: 'string', maxLength: 255 }),
        indentationLevel: own('indentationLevel', {
          type: 'integer',
          min: 0,
        }),
        dataSource: pick('dataSource', DATA_SOURCES),
        balanceType: pick('balanceType', BALANCE_TYPES, { required: false }),
        boldText: own('boldText', { type: 'boolean', default: false }),
        italicText: own('italicText', { type: 'boolean', default: false }),
        hiddenCalculation: own('hiddenCalculation', {
          type: 'boolean',
          default: false,
        }),
        hideWhenEmpty: own('hideWhenEmpty', {
          type: 'boolean',
          default: false,
        }),
        reverseSign: own('reverseSign', { type: 'boolean', default: false }),
        calculationFormula: own('calculationFormula', { type: 'text' }),
        includeInCharts: own('includeInCharts', {
          type: 'boolean',
          default: false,
        }),
        color: own('color', { type: 'string', maxLength: 32 }),
        fieldtype: pick('fieldtype', VALUE_TYPES, { required: false }),
        advancedFiltering: own('advancedFiltering', {
          type: 'boolean',
          default: false,
        }),
      },
    },
  ],
);
export const TEMPLATE_DECLARED: DocumentType =
  defineDocumentType(templateDeclared);

type Row = Record<string, unknown>;

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1';

/** A row the framework typed, as the validator reads it. */
export function seedOf(row: Row): TemplateRowSeed {
  return {
    referenceCode: text(row.referenceCode) ?? '',
    displayName: text(row.displayName) ?? '',
    indentationLevel: Number(row.indentationLevel ?? 0),
    dataSource: text(row.dataSource) as TemplateRowSeed['dataSource'],
    ...(text(row.balanceType)
      ? { balanceType: text(row.balanceType) as TemplateRowSeed['balanceType'] }
      : {}),
    boldText: flag(row.boldText),
    italicText: flag(row.italicText),
    hiddenCalculation: flag(row.hiddenCalculation),
    hideWhenEmpty: flag(row.hideWhenEmpty),
    reverseSign: flag(row.reverseSign),
    ...(text(row.calculationFormula)
      ? { calculationFormula: text(row.calculationFormula)! }
      : {}),
  };
}

/** The template's rules: the rows are checked as ERPNext's `before_validate` and `validate` do (financial_report_template.py:34, :54). */
export function templateRules(registry: SourceRegistry): DocumentRules {
  return {
    lines: async (_context, change) => {
      const rows = change.lines?.[TEMPLATE_ROWS];
      if (!rows) return;
      // `clear_hidden_fields`: a balance type only means something to an account row, a formula only to a row with a value.
      for (const row of rows) {
        if (text(row.dataSource) !== 'accountData') row.balanceType = null;
        if (
          ['blankLine', 'columnBreak', 'sectionBreak'].includes(
            String(row.dataSource),
          )
        )
          row.calculationFormula = null;
      }
      const problems = validateRows(rows.map(seedOf), registry);
      if (problems.length) {
        const first = problems[0];
        throw new AccountingError(
          first.reason as AccountingErrorReason,
          first.message,
          first.row ? `lines.${TEMPLATE_ROWS}.${first.row - 1}` : undefined,
          { problems: problems.slice(0, 20) },
        );
      }
    },
  };
}

/** `after_rename`: what names the old category by its name names the new one. */
export function categoryRules(): DocumentRules {
  return {
    afterUpdate: async (context, change) => {
      const next = text(change.values.name);
      const previous = text(change.before.name);
      if (!next || !previous || next === previous) return;
      const tx = context.tx;
      await tx.query
        .updateTable('accounts')
        .set({ accountCategory: next })
        .where('accountCategory', '=', previous)
        .execute();
      const rows = await tx.query
        .selectFrom('financialReportRows')
        .select(['id', 'calculationFormula'])
        .where('dataSource', '=', 'accountData')
        .execute<{ id: string; calculationFormula: string | null }>();
      const needle = JSON.stringify(previous);
      for (const row of rows)
        if (row.calculationFormula?.includes(needle))
          await tx.query
            .updateTable('financialReportRows')
            .set({
              calculationFormula: row.calculationFormula
                .split(needle)
                .join(JSON.stringify(next)),
            })
            .where('id', '=', row.id)
            .execute();
    },
    beforeRemove: async (context, target) => {
      const name = text(target.before.name);
      if (!name) return;
      const used = await context.tx.query
        .selectFrom('accounts')
        .select(['id'])
        .where('accountCategory', '=', name)
        .limit(1)
        .execute<{ id: string }>();
      if (used.length)
        throw new AccountingError(
          'ACCOUNTING_ACCOUNT_CATEGORY_IN_USE',
          `${name} is the category of an account.`,
        );
    },
  };
}

const catalogRow = (userId: string | null, now: Date) => ({
  active: true,
  ownerId: userId,
  createdById: userId,
  updatedById: userId,
  createdAt: now,
  updatedAt: now,
});

export interface SeedReport {
  readonly categoriesAdded: number;
  readonly templatesAdded: number;
}

/**
 * Adds the TT99 categories and the TT99 templates that are missing, by name; one that exists is never changed (an administrator may have
 * edited it). The codes are fixed so a second company-install of the same seed does not collide with a numbering pattern.
 */
export async function seedTt99(
  tx: DatabaseConnection,
  userId: string | null,
): Promise<SeedReport> {
  const now = new Date();
  const have = new Set(
    (
      await tx.query
        .selectFrom(ACCOUNT_CATEGORY_COLLECTION)
        .select(['name'])
        .execute<{ name: string }>()
    ).map((row) => row.name),
  );
  const fresh = TT99_CATEGORIES.filter((category) => !have.has(category.name));
  for (let at = 0; at < fresh.length; at += 100)
    await tx.query
      .insertInto(ACCOUNT_CATEGORY_COLLECTION)
      .values(
        fresh.slice(at, at + 100).map((category) => ({
          id: randomUUID(),
          code: `NTK-${category.name.split(' ')[0]}`,
          ...catalogRow(userId, now),
          name: category.name,
          rootType: category.rootType,
          description: null,
          searchText: `|${normalizeSearch(category.name)}|`,
        })),
      )
      .execute();
  const haveTemplates = new Set(
    (
      await tx.query
        .selectFrom(TEMPLATE_COLLECTION)
        .select(['name'])
        .execute<{ name: string }>()
    ).map((row) => row.name),
  );
  let templatesAdded = 0;
  for (const template of [...TT99_TEMPLATES, GROSS_NET_TEMPLATE]) {
    if (haveTemplates.has(template.templateName)) continue;
    const id = randomUUID();
    await tx.query
      .insertInto(TEMPLATE_COLLECTION)
      .values({
        id,
        code: `KBC-${template.key}`,
        ...catalogRow(userId, now),
        name: template.templateName,
        reportType: template.reportType,
        columnLayout: template.columnLayout,
        compareDefault: template.compareDefault,
        negativeStyle: template.negativeStyle,
        searchText: `|${normalizeSearch(template.templateName)}|`,
      })
      .execute();
    const rows = template.rows.map((row, index) => ({
      id: randomUUID(),
      documentId: id,
      sort: index + 1,
      referenceCode: row.referenceCode,
      displayName: row.displayName,
      indentationLevel: row.indentationLevel,
      dataSource: row.dataSource,
      balanceType: row.balanceType ?? null,
      boldText: row.boldText,
      italicText: row.italicText,
      hiddenCalculation: row.hiddenCalculation,
      hideWhenEmpty: row.hideWhenEmpty,
      reverseSign: row.reverseSign,
      calculationFormula: row.calculationFormula ?? null,
      includeInCharts: row.includeInCharts ?? false,
      color: row.color ?? null,
      fieldtype: row.fieldtype ?? null,
      advancedFiltering: row.advancedFiltering ?? false,
    }));
    for (let at = 0; at < rows.length; at += 100)
      await tx.query
        .insertInto('financialReportRows')
        .values(rows.slice(at, at + 100))
        .execute();
    templatesAdded += 1;
  }
  return { categoriesAdded: fresh.length, templatesAdded };
}

export interface AssignReport extends SeedReport {
  /** Accounts that had no category and now have one. */
  readonly assigned: number;
  /** Accounts the table names that this company's chart does not have. */
  readonly missing: number;
  /** Accounts that already had a category, which the assignment left as the user set them. */
  readonly kept: number;
}

/**
 * "Gán nhóm theo TT99" (gd2-bao-cao.md 6.6 and 10 step 5): fills the category of the ledger accounts that have none, by account number,
 * and never changes one that has a category (the user's choice stands). It first adds the TT99 categories and templates that are missing.
 * `assignment` is number to category name, from the chart file.
 */
export async function assignTt99(
  tx: DatabaseConnection,
  userId: string | null,
  assignment: Readonly<Record<string, string>>,
): Promise<AssignReport> {
  const seeded = await seedTt99(tx, userId);
  const accounts = await tx.query
    .selectFrom('accounts')
    .select(['id', 'accountNumber', 'accountCategory', 'isGroup'])
    .execute<{
      id: string;
      accountNumber: string | null;
      accountCategory: string | null;
      isGroup: boolean;
    }>();
  const byNumber = new Map(
    accounts.filter((a) => a.accountNumber).map((a) => [a.accountNumber!, a]),
  );
  let assigned = 0;
  let kept = 0;
  let missing = 0;
  const now = new Date();
  for (const [number, category] of Object.entries(assignment)) {
    const account = byNumber.get(number);
    if (!account) {
      missing += 1;
      continue;
    }
    if (account.accountCategory) {
      kept += 1;
      continue;
    }
    await tx.query
      .updateTable('accounts')
      .set({ accountCategory: category, updatedAt: now, updatedById: userId })
      .where('id', '=', account.id)
      .execute();
    assigned += 1;
  }
  return { ...seeded, assigned, missing, kept };
}
