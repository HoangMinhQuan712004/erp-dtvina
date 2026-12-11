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
import type { AccountingFramework } from '../framework.js';
import { TT99_CATEGORIES, type CategorySeed } from './tt99-categories.js';
import { TT133_CATEGORIES } from './tt133-categories.js';
import { TT133_SET_TEMPLATES } from './tt133-sets-templates.js';
import { TT133_TEMPLATES } from './tt133-templates.js';
import { interimBase, isInterimForm } from './interim.js';
import { TT99_SET_TEMPLATES } from './tt99-sets-templates.js';
import { TT99_TEMPLATES } from './tt99-templates.js';
import type { TemplateSeed } from './template-types.js';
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

/**
 * Circular 133's templates: the going-concern set (`tt133-templates.ts`) and the sets of the other bases (`tt133-sets-templates.ts`:
 * not going concern B01-DNNKLT, micro B01-DNSN and B02-DNSN; docs/design/accounting-fields/bctc-bo-sung.md 2).
 */
export const TT133_ALL_TEMPLATES: readonly TemplateSeed[] = [
  ...TT133_TEMPLATES,
  ...TT133_SET_TEMPLATES,
];

/**
 * Circular 99's templates: the going-concern set (`tt99-templates.ts`) and B01-DNKLT of an enterprise that is not a going concern
 * (`tt99-sets-templates.ts`; its B02 and B03 are on the same forms, Điều 24 khoản 3).
 */
export const TT99_ALL_TEMPLATES: readonly TemplateSeed[] = [
  ...TT99_TEMPLATES,
  ...TT99_SET_TEMPLATES,
];

/** The names of the statutory templates (statutory statements) of both regimes. */
export const STATUTORY_TEMPLATE_NAMES: ReadonlySet<string> = new Set(
  [...TT99_ALL_TEMPLATES, ...TT133_ALL_TEMPLATES].map(
    (template) => template.templateName,
  ),
);

/** The template set of a regime (docs/design/accounting-fields/tt133.md). */
export const FRAMEWORK_TEMPLATES: Record<
  AccountingFramework,
  readonly TemplateSeed[]
> = { tt99: TT99_ALL_TEMPLATES, tt133: TT133_ALL_TEMPLATES };
const FRAMEWORK_CATEGORIES: Record<
  AccountingFramework,
  readonly CategorySeed[]
> = { tt99: TT99_CATEGORIES, tt133: TT133_CATEGORIES };

/**
 * The template of a statement in a regime. Circular 99 has one balance sheet (`B01`); Circular 133 has two, `B01a` (the going-concern
 * form that does not split short and long term) and `B01b` (the form that does); `b01` names `B01b` for a 133 company, the form the
 * circular shows first for an enterprise that has the detail (the menu offers both, `statutoryTemplateKeys`).
 */
export type StatutoryReport =
  | 'b01'
  | 'b01a'
  | 'b01b'
  | 'b01klt'
  | 'b01sn'
  | 'b02'
  | 'b02a'
  | 'b02b'
  | 'b02klt'
  | 'b02sn'
  | 'b03'
  | 'b03a'
  | 'b03b'
  | 'b03klt';

export function statutoryTemplateName(
  report: StatutoryReport,
  method: 'indirect' | 'direct',
  framework: AccountingFramework = 'tt99',
): string {
  // An interim statement of Thông tư 99 is read from the annual template (`interim.ts`).
  if (framework === 'tt99' && isInterimForm(report))
    return statutoryTemplateName(interimBase(report), method, framework);
  const key =
    report === 'b03' || report === 'b03klt'
      ? method === 'direct'
        ? 'B03D'
        : 'B03I'
      : report === 'b01'
        ? framework === 'tt133'
          ? 'B01b'
          : 'B01'
        : report === 'b01a'
          ? 'B01a'
          : report === 'b01b'
            ? 'B01b'
            : report === 'b02klt'
              ? 'B02'
              : report.toUpperCase();
  const found = FRAMEWORK_TEMPLATES[framework].find(
    (template) => template.key === key,
  );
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
  null,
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
  null,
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
export function seedTt99(
  tx: DatabaseConnection,
  userId: string | null,
): Promise<SeedReport> {
  return seedFramework(tx, userId, 'tt99');
}

/** The same for the regime a company uses (`tt133`: the categories `TT133-*` and the B01a, B01b, B02, B03 of Circular 133). */
export async function seedFramework(
  tx: DatabaseConnection,
  userId: string | null,
  framework: AccountingFramework,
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
  const fresh = FRAMEWORK_CATEGORIES[framework].filter(
    (category) => !have.has(category.name),
  );
  for (let at = 0; at < fresh.length; at += 100)
    await tx.query
      .insertInto(ACCOUNT_CATEGORY_COLLECTION)
      .values(
        fresh.slice(at, at + 100).map((category) => ({
          id: randomUUID(),
          code: category.name,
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
  for (const template of FRAMEWORK_TEMPLATES[framework]) {
    if (haveTemplates.has(template.templateName)) continue;
    const id = randomUUID();
    await tx.query
      .insertInto(TEMPLATE_COLLECTION)
      .values({
        id,
        code: template.templateName,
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
