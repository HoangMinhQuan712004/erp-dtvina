import { dayText } from '#lib/day-text';

import { periodParts, type PeriodBlocker } from './data.js';

/**
 * What stops a period from being closed, in words (docs/design/mockups/kho/chot-ky.html, state quy-chan). The server sends a `reason` and its
 * `metadata`; the sentence is the screen's, so it follows the language and names the voucher and the day. A reason it does not know shows the
 * server's own message.
 */
type Translate = (key: string, options?: Record<string, unknown>) => string;

export function blockerText(t: Translate, blocker: PeriodBlocker): string {
  const meta = blocker.metadata ?? {};
  const named = (period: unknown): { period: string; periodCap: string } => {
    const label = typeof period === 'string' ? period : '';
    const parts = periodParts(label);
    return {
      period: t(`stockUi.period.names.${parts.kind}`, { n: parts.n }),
      periodCap: t(`stockUi.period.namesCap.${parts.kind}`, { n: parts.n }),
    };
  };
  switch (blocker.reason) {
    case 'ACCOUNTING_STOCK_REPOST_PENDING': {
      const voucher = typeof meta.voucherNo === 'string' ? meta.voucherNo : '';
      const day =
        typeof meta.postingDate === 'string' ? dayText(meta.postingDate) : '';
      const count = Number(meta.orders ?? 1);
      return voucher && day
        ? t('stockUi.period.blockers.repost', { count, voucher, day })
        : t('stockUi.period.blockers.repostPlain', { count });
    }
    case 'ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN':
      return t('stockUi.period.blockers.previous', named(meta.period));
    case 'ACCOUNTING_STOCK_CLOSING_DATE': {
      const end = typeof meta.endDate === 'string' ? meta.endDate : '';
      if (!end) return blocker.message;
      const next = new Date(`${end}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      return t('stockUi.period.blockers.notOver', {
        day: dayText(next.toISOString().slice(0, 10)),
      });
    }
    default:
      return blocker.message;
  }
}
