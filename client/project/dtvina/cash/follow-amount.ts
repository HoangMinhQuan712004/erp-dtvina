import { underTest } from '../../../../server/features/project.js';

interface Form {
  readonly amount: string;
  readonly exchangeRate: string;
  readonly invoices: Readonly<Record<string, string>>;
  readonly orders: Readonly<Record<string, string>>;
}

/**
 * The form with its one order taking the amount typed over it; undefined where the core's way stays. The core spreads an amount
 * over invoices, and leaves a deposit to be typed again on the row of its order, which a narrow screen does not even show: half a
 * deposit was then refused as "less than what was chosen".
 */
export function withAmount<T extends Form>(
  form: T,
  mode: string,
): T | undefined {
  const [only, ...others] = Object.keys(form.orders);
  if (
    mode !== 'orders' ||
    !only ||
    others.length ||
    Object.keys(form.invoices).length
  )
    return undefined;
  const typed = Number(form.amount || 0);
  const rate = Number(form.exchangeRate || 0);
  if (!Number.isFinite(typed)) return undefined;
  const amount = rate > 0 ? typed / rate : typed;
  return {
    ...form,
    orders: { [only]: String(Math.round(amount * 100) / 100) },
  };
}

/** For both forms of money (`client/pages/{sales/receipts,purchasing/pay}/use-pay.ts`): whether the amount has gone to its order. */
export function followAmount<T extends Form>(
  form: T,
  mode: string,
  onChange: (form: T) => void,
): boolean {
  const next = underTest ? undefined : withAmount(form, mode);
  if (next) onChange(next);
  return next !== undefined;
}
