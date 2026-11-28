import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

import { useSettingsData } from '../hooks.js';
import { partsOf } from './closing-model.js';

/**
 * The muted word after the Khoá sổ tab's name, "đến 31/10", on every tab of Kế toán while the books are closed
 * (docs/design/accounting-ui.md, "Khung trang"): read from the company, in the viewer's day and month order. A tab that
 * already holds the date passes its own value and the request is not made.
 */
export function useClosingTabHints(
  /** The saved closing date when the tab has it (`yyyy-mm-dd`, or `''`); `undefined` asks the company. */
  known?: string,
): Readonly<Record<string, string>> | undefined {
  const { t, i18n } = useTranslation();
  const request = useSettingsData<{
    data: { accountsFrozenTillDate?: unknown };
  }>('accounting/company', { active: known === undefined });
  const raw =
    known ??
    (typeof request.data?.data.accountsFrozenTillDate === 'string'
      ? request.data.data.accountsFrozenTillDate
      : '');
  const language = i18n.language;
  return useMemo(() => {
    const parts = partsOf(raw);
    if (!parts) return undefined;
    // Day and month in the viewer's order, always joined by "/" (a locale such as vi writes "31-10" otherwise).
    const day = new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: '2-digit',
    })
      .formatToParts(new Date(parts.year, parts.month - 1, parts.day))
      .filter((part) => part.type === 'day' || part.type === 'month')
      .map((part) => part.value)
      .join('/');
    return { accountingClosing: t('accounting.closing.tabHint', { day }) };
  }, [raw, language, t]);
}
