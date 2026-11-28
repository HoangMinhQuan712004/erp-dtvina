import { useTranslation } from '@nocobase/i18n/client';

/** Whether a posting date falls on or before the day the books are closed up to (`accountsFrozenTillDate`). */
export const isFrozen = (posting: string, frozenTill: string): boolean =>
  Boolean(frozenTill) && Boolean(posting) && posting <= frozenTill;

export interface CreditWarning {
  readonly reason: string;
  readonly message?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** What a credit or overdue warning says, with the limit, what the customer owes and the excess in the person's number format. */
export function useCreditText(): (warning: CreditWarning) => string {
  const { t, i18n } = useTranslation();
  const money = (value: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  return (warning) => {
    const metadata = warning.metadata ?? {};
    const limit = Number(metadata.limit ?? 0);
    const outstanding = Number(metadata.outstanding ?? 0);
    return t(`accountingInvoice.credit.${warning.reason}`, {
      defaultValue: warning.message ?? warning.reason,
      limit: money(limit),
      outstanding: money(outstanding),
      excess: money(Math.max(0, outstanding - limit)),
    });
  };
}

