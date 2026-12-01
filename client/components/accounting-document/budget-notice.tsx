/* eslint-disable react-refresh/only-export-components -- the hooks and the strips that use them are one piece */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useCallback,
  useEffect,
  useState,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';

import { formatAmount } from '../../pages/catalogs/form-model.js';
import { useDimensions } from '../../pages/accounting/dimensions/use-dimensions.js';
import { useRoutePaths } from '../../pages/accounting/home/use-route-paths.js';

/**
 * What the server says of a budget a voucher goes over (B18): the `data` of a notice in the answer of a step (a budget set to `Warn`,
 * told to the person who pressed it and not kept, as ERPNext's msgprint) and the `metadata` of the refusal `ACCOUNTING_BUDGET_EXCEEDED`
 * (a budget set to `Stop`, a throw) are the same record. The sentences are built here from it, in the person's language; the server's
 * own English sentence is never shown.
 */
export interface BudgetExcess {
  readonly kind?: string;
  readonly budget?: string;
  readonly budgetNumber?: string;
  readonly account?: string;
  readonly accountLabel?: string;
  readonly against?: string;
  readonly value?: string;
  readonly valueLabel?: string;
  readonly budgetAmount?: number;
  readonly exceededBy?: number;
  readonly action?: string | null;
}

/** The record of a refusal or a warning as the screen reads it, whatever is missing from it left out. */
export function excessOf(data: unknown): BudgetExcess | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const found = data as Record<string, unknown>;
  if (typeof found.budget !== 'string' && typeof found.budgetNumber !== 'string')
    return undefined;
  return found;
}

const known = new Map<string, string>();

/** The number of a budget from its id: `undefined` while it is read, `''` when it cannot be (never the id). */
export function useBudgetNumber(id: string | undefined): string | undefined {
  const api = useApiClient();
  const [fetched, setFetched] = useState<Readonly<Record<string, string>>>({});
  useEffect(() => {
    let live = true;
    if (!id || known.has(id)) return undefined;
    void api
      .request<{ data: { number?: string } }>({
        path: `documents/budget/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        const found = typeof data.number === 'string' ? data.number : '';
        known.set(id, found);
        if (live) setFetched((was) => ({ ...was, [id]: found }));
      })
      .catch(() => live && setFetched((was) => ({ ...was, [id]: '' })));
    return () => {
      live = false;
    };
  }, [api, id]);
  return id ? (known.get(id) ?? fetched[id]) : '';
}

/** The address of a budget's drawer, or `undefined` when the person may not open budgets. */
export function useBudgetAddress(): (id: string) => string | undefined {
  const list = useRoutePaths(['accountingBudgets']).get('accountingBudgets');
  return useCallback(
    (id: string) => (list ? `${list}/${encodeURIComponent(id)}` : undefined),
    [list],
  );
}

/** The link that opens a budget by its number. The number is the server's; the id stays in the address. */
export function BudgetLink({
  id,
  number,
  label,
  className,
}: {
  readonly id: string;
  /** The number the page knows; left out, it is read. */
  readonly number?: string;
  /** What the link says, from the number. Left out, the number alone. */
  readonly label?: (number: string) => string;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const address = useBudgetAddress();
  const read = useBudgetNumber(number ? undefined : id);
  const shown = number || read;
  const to = address(id);
  if (!to) return null;
  if (shown === undefined)
    return (
      <span
        data-slot='budget-link-pending'
        aria-hidden
        className='inline-block h-4 w-24 animate-pulse rounded bg-muted align-middle'
      />
    );
  const text = shown || t('accounting.budget.title');
  return (
    <Link
      to={to}
      data-slot='budget-link'
      className={
        className ??
        'inline-flex items-center font-medium break-words text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11'
      }
    >
      {label ? label(text) : text}
    </Link>
  );
}

/** The sentence of one excess ("Ngân sách NS-… của tài khoản … theo bộ phận … là …"), from the server's record. */
export function useBudgetSentence(): (data: BudgetExcess) => string {
  const { t, i18n } = useTranslation();
  const { active } = useDimensions();
  return useCallback(
    (data: BudgetExcess): string => {
      const money = (value: number | undefined) =>
        formatAmount(String(value ?? 0), i18n.language);
      const dimension = active.find((item) => item.fieldname === data.against);
      const against = dimension
        ? dimension.label.toLocaleLowerCase()
        : data.against !== 'project' && data.against !== 'costCenter' && data.against
          ? t('accounting.budgetNotice.against.dimension')
          : t(
            data.against === 'project'
              ? 'accounting.budgetNotice.against.project'
              : 'accounting.budgetNotice.against.costCenter',
          );
      const kind = ['annual', 'monthly', 'cumulativeAnnual', 'cumulativeMonthly'].includes(
        data.kind ?? '',
      )
        ? (data.kind as string)
        : 'annual';
      return t(`accounting.budgetNotice.sentence.${kind}`, {
        number: data.budgetNumber ?? '',
        account: data.accountLabel ?? '',
        against,
        value: data.valueLabel ?? '',
        limit: money(data.budgetAmount),
        excess: money(data.exceededBy),
      });
    },
    [t, i18n.language, active],
  );
}

/** One excess as a line: its sentence and the link that opens its budget. */
export function BudgetExcessLine({
  data,
  note,
}: {
  readonly data: BudgetExcess;
  readonly note?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const sentence = useBudgetSentence();
  return (
    <span data-slot='budget-excess' className='flex flex-col gap-1'>
      <span className='break-words'>{sentence(data)}</span>
      {note && data.action === 'stop' ? (
        <span className='text-muted-foreground'>
          {t('accounting.budgetNotice.exceptionRole')}
        </span>
      ) : null}
      {data.budget ? (
        <BudgetLink
          id={data.budget}
          number={data.budgetNumber}
          label={(number) => t('accounting.budgetNotice.openBudget', { number })}
        />
      ) : null}
    </span>
  );
}
