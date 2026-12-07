import { useTranslation } from '@nocobase/i18n/client';
import { type ReactElement } from 'react';
import { Link } from 'react-router';


import type { VoucherOpener } from '../reports/voucher.js';

/**
 * What the three asset reports share: where a card opens (a drawer over the report, so closing it returns to the report with its filters
 * on the URL), and the cells that name a record.
 */

const LINK =
  'inline-flex pointer-coarse:min-h-11 items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring';

/** The number of a card, which opens the card. */
export function AssetNumber({
  id,
  number,
  href,
}: {
  readonly id: string;
  readonly number: string | null;
  readonly href: (id: string) => string | undefined;
}): ReactElement | null {
  if (!number) return null;
  const to = href(id);
  return to ? (
    <Link to={to} data-slot='asset-link' className={LINK}>
      {number}
    </Link>
  ) : (
    <span>{number}</span>
  );
}

/** A voucher's number, which opens it as a drawer over the report. */
export function VoucherNumber({
  opener,
  type,
  id,
  number,
}: {
  readonly opener: VoucherOpener;
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!number) return null;
  const to = opener.hrefOf({ voucherType: type, voucherNo: id });
  return to ? (
    <Link to={to} data-slot='voucher-link' className={LINK}>
      {number}
    </Link>
  ) : (
    <span title={t('accountingReports.voucher.denied')}>{number}</span>
  );
}
