import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { flag, forgetCompanyRow, text } from '../accounting/records.js';
import { termsTemplateProblem } from '../accounting/terms.js';
import type { DocumentRules } from '../documents/rules.js';

type Row = Record<string, unknown>;

/** language.py `validate_with_regex`: begins and ends with a letter, between them letters, hyphens and underscores. */
const LANGUAGE_CODE = /^[a-zA-Z]+[-_]*[a-zA-Z]+$/u;

/** Language (core/doctype/language/language.py `validate`, `before_rename`): the name is the code. */
export function languageRules(): DocumentRules {
  const check = (name: unknown): void => {
    if (typeof name === 'string' && !LANGUAGE_CODE.test(name))
      throw new AccountingError(
        'ACCOUNTING_LANGUAGE_CODE',
        'Language Code must begin and end with a letter and can only contain letters, hyphen or underscore.',
        'name',
      );
  };
  return {
    beforeCreate: async (_context, values) => check(values.name),
    beforeUpdate: async (_context, change) =>
      'name' in change.values ? check(change.values.name) : undefined,
  };
}

/** Whether `code` is an ISO 3166 alpha-2 code (`pycountry.countries.lookup`, country.py:`validate`). */
const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
export function isCountryCode(code: string): boolean {
  if (!/^[A-Z]{2}$/u.test(code)) return false;
  try {
    const name = regions.of(code);
    // CLDR names an unassigned code "Unknown Region" (ZZ) or gives it back; pycountry knows only the assigned ones.
    return name !== undefined && name !== code && name !== 'Unknown Region';
  } catch {
    return false;
  }
}

/** Country (geo/doctype/country/country.py `validate`): the code is a valid ISO 3166 alpha-2 code, kept in upper case. */
export function countryRules(): DocumentRules {
  const check = (values: Row): void => {
    if (!('countryCode' in values)) return;
    const code = (text(values.countryCode) ?? '')
      .trim()
      .toUpperCase();
    if (!isCountryCode(code))
      throw new AccountingError(
        'ACCOUNTING_COUNTRY_CODE',
        `${String(values.countryCode)} is not a valid ISO 3166 ALPHA-2 code.`,
        'countryCode',
      );
    values.countryCode = code;
  };
  return {
    beforeCreate: async (_context, values) => check(values),
    beforeUpdate: async (_context, change) => check(change.values),
  };
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');

const sizeOf = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

/**
 * letter_head.py `set_image_as_html`: the header (and the footer) taken from an image is made into HTML, the image at the width or the
 * height, whichever is the larger of the two sizes. Without an image the content is left as it is (ERPNext only warns).
 */
export function imageHtml(
  image: string,
  alt: string,
  align: string,
  width: unknown,
  height: unknown,
): string {
  const wide = sizeOf(width);
  const high = sizeOf(height);
  const dimension = wide > high ? 'width' : 'height';
  const value = dimension === 'width' ? wide : high;
  const shown = value ? String(value) : '';
  return `<div style="text-align: ${align.toLowerCase()};">\n<img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}"\n${dimension}="${shown}" style="${dimension}: ${shown}px;">\n</div>`;
}

/** Fills `content` and `footer` from the images the way `validate` → `set_image` does. */
function setImages(merged: Row, values: Row): void {
  const name = text(merged.name) ?? '';
  if (merged.source === 'image' && text(merged.image))
    values.content = imageHtml(
      String(merged.image),
      name,
      text(merged.align) ?? 'left',
      merged.imageWidth,
      merged.imageHeight,
    );
  if (merged.footerSource === 'image' && text(merged.footerImage))
    values.footer = imageHtml(
      String(merged.footerImage),
      name,
      text(merged.footerAlign) ?? 'left',
      merged.footerImageWidth,
      merged.footerImageHeight,
    );
}

const bothError = (): AccountingError =>
  new AccountingError(
    'ACCOUNTING_LETTER_HEAD_DISABLED_DEFAULT',
    'Letter Head cannot be both disabled and default',
    'isDefault',
  );

/**
 * Letter Head (printing/doctype/letter_head/letter_head.py): a letter head cannot be both disabled and the default; a new one that is
 * not the default becomes it when none of its kind (`letter_head_for`) is; making one the default takes the mark off the other of its
 * kind (`set_as_default`). The header and footer HTML follow the image when the source is Image.
 */
export function letterHeadRules(): DocumentRules {
  const clearOthers = async (
    tx: DatabaseConnection,
    id: string,
    kind: unknown,
  ): Promise<void> => {
    await tx.query
      .updateTable('letterHeads')
      .set({ isDefault: false })
      .where('id', '!=', id)
      .where('letterHeadFor', '=', String(kind))
      .where('isDefault', '=', true)
      .execute();
  };
  // Application change (owner order 2026-12-15, Công ty page): the default letter heads are chosen in In ấn by the "Mặc định"
  // mark of each use, no longer in two boxes of the Công ty page. The company's own two fields (read by `invoice-rules`
  // and `reportLetterHead` first) follow the mark, so a head set as the default there is the one the documents print with.
  const followCompany = async (
    tx: DatabaseConnection,
    id: string,
    kind: unknown,
  ): Promise<void> => {
    await tx.query
      .updateTable('companies')
      .set(
        String(kind) === 'report'
          ? { defaultLetterHeadReport: id }
          : { defaultLetterHead: id },
      )
      .where('id', '=', 'main')
      .execute();
    // The company row is read through a cache for the rest of the transaction's reads.
    forgetCompanyRow(tx);
  };
  return {
    beforeCreate: async ({ tx }, values) => {
      const merged: Row = { letterHeadFor: 'docType', ...values };
      setImages(merged, values);
      if (!flag(values.isDefault)) {
        const other = await tx.query
          .selectFrom('letterHeads')
          .select(['id'])
          .where('isDefault', '=', true)
          .where('letterHeadFor', '=', String(merged.letterHeadFor))
          .executeTakeFirst<Row>();
        if (!other) values.isDefault = true;
      }
    },
    beforeUpdate: async (_context, change) => {
      const merged: Row = { ...change.before, ...change.values };
      if (!flag(change.before.active) && flag(merged.isDefault)) throw bothError();
      setImages(merged, change.values);
    },
    afterCreate: async ({ tx }, created) => {
      const row = await tx.query
        .selectFrom('letterHeads')
        .select(['isDefault', 'letterHeadFor'])
        .where('id', '=', created.id)
        .executeTakeFirst<Row>();
      if (row && flag(row.isDefault)) {
        await clearOthers(tx, created.id, row.letterHeadFor);
        await followCompany(tx, created.id, row.letterHeadFor);
      }
    },
    afterUpdate: async ({ tx }, change) => {
      const row = await tx.query
        .selectFrom('letterHeads')
        .select(['isDefault', 'letterHeadFor'])
        .where('id', '=', change.id)
        .executeTakeFirst<Row>();
      if (row && flag(row.isDefault)) {
        await clearOthers(tx, change.id, row.letterHeadFor);
        await followCompany(tx, change.id, row.letterHeadFor);
      }
    },
    beforeActive: async (_context, change) => {
      if (!change.active && flag(change.before.isDefault)) throw bothError();
    },
  };
}

/**
 * Terms and Conditions (setup/doctype/terms_and_conditions/terms_and_conditions.py `validate`): the template is one the app can
 * render, and a template in use applies to selling or to buying.
 */
export function termsRules(): DocumentRules {
  const check = (merged: Row, active: boolean): void => {
    const problem = termsTemplateProblem(text(merged.terms));
    if (problem)
      throw new AccountingError('ACCOUNTING_TERMS_TEMPLATE', problem, 'terms', {
        problem,
      });
    if (active && !flag(merged.selling) && !flag(merged.buying))
      throw new AccountingError(
        'ACCOUNTING_TERMS_NO_MODULE',
        'At least one of the Applicable Modules should be selected',
        'selling',
      );
  };
  return {
    beforeCreate: async (_context, values) =>
      check({ selling: true, buying: true, ...values }, true),
    beforeUpdate: async (_context, change) =>
      check(
        { ...change.before, ...change.values },
        flag(change.before.active),
      ),
    beforeActive: async (_context, change) => {
      if (change.active) check({ ...change.before }, true);
    },
  };
}
