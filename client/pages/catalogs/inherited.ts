import { useTranslation } from '@nocobase/i18n/client';

import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';

import type { CatalogConfig } from './config.js';
import { formatAmount } from './form-model.js';
import type { LineHints } from './lines-editor.js';

/** `GET /api/accounting/inherited` (server/routes/accounting-hints.ts). */
interface InheritedHint {
  readonly kind: 'record' | 'amount';
  readonly text?: string;
  readonly amount?: string;
  readonly from: 'group' | 'company';
  readonly fromName: string | null;
}

interface InheritedAnswer {
  readonly data: {
    readonly fields: Readonly<Record<string, InheritedHint>>;
    readonly showAdvanceAccount: boolean;
    readonly showOverdueThreshold: boolean;
  };
}

/** What a form says about the values its empty accounting cells take, ready to hand to the fields and the line tables. */
export interface InheritedHints {
  /** Words by field (`paymentTerms`) and by `<line>.<field>` (`accounts.account`). */
  readonly texts: Readonly<Record<string, string>>;
  /** The cells the form leaves out for now. */
  readonly hidden: readonly string[];
  /** The line tables' share of the above. */
  readonly forLines: LineHints;
}

const NONE: InheritedHints = {
  texts: {},
  hidden: [],
  forLines: { texts: {}, hidden: [] },
};

/** The cells that are on the form only while the company or the settings ask for them. */
const ADVANCE = 'accounts.advanceAccount';
const OVERDUE = 'creditLimits.overdueBillingThreshold';

/**
 * What the empty accounting cells of a customer, supplier, item or group will take ("Công ty: 5111 Doanh thu", "Nhóm hàng
 * Cà phê: 5111 Doanh thu"; docs/design/accounting-ui.md, "Làm lại 4"): the value of the record's group, or of the company, read from the server
 * with the group the form holds now. A catalog without `inherits` has none.
 */
export function useInheritedHints(
  config: CatalogConfig,
  values: Readonly<Record<string, string>>,
): InheritedHints {
  const { t, i18n } = useTranslation();
  const inherits = config.inherits;
  // Nhóm hàng switched off: an item still takes the group's value, but the group is not named (tat-phan-he-kiem-ke 4.7).
  const unnamed = useFeatureOff('itemGroup') && config.key === 'item';
  const group = inherits?.group ? (values[inherits.group] ?? '') : '';
  const path = inherits
    ? `accounting/inherited?type=${config.key}${group ? `&group=${encodeURIComponent(group)}` : ''}`
    : '';
  const read = useListData<InheritedAnswer>(path, {
    active: Boolean(inherits),
    keepPreviousData: true,
  });
  const answer = inherits && read.data ? read.data.data : undefined;
  if (!inherits || !answer) {
    // Until the server answers the cells that depend on it stay out, so none of them appears and goes.
    return inherits
      ? {
          ...NONE,
          hidden: [ADVANCE, OVERDUE],
          forLines: { texts: {}, hidden: [ADVANCE, OVERDUE] },
        }
      : NONE;
  }
  const texts: Record<string, string> = {};
  for (const [field, hint] of Object.entries(answer.fields)) {
    const value =
      hint.kind === 'amount'
        ? `${formatAmount(hint.amount ?? '', i18n.language)} ${t('catalogs.common.currency')}`
        : (hint.text ?? '');
    texts[field] =
      unnamed && hint.from === 'group'
        ? t('features.inheritedDefault', { value })
        : hint.from === 'company' || !hint.fromName
          ? t('catalogForm.inherited.fromCompany', { value })
          : t(`catalogForm.inherited.fromGroup.${config.key}`, {
              name: hint.fromName,
              value,
            });
  }
  const hidden = [
    ...(answer.showAdvanceAccount ? [] : [ADVANCE]),
    ...(answer.showOverdueThreshold ? [] : [OVERDUE]),
  ];
  return { texts, hidden, forLines: { texts, hidden } };
}
