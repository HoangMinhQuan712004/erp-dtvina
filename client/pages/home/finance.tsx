import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { resolveDocumentLinks } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import { HomeBlock } from './block.js';
import { FinanceChart, type FinanceMonth } from './finance-chart.js';

/**
 * "Tình hình tài chính": cash, bank, receivable and payable today and the year's revenue and expense by month, each figure
 * opening the report it is read from. Only a viewer of the accounting reports asks for it; while the books hold no entry
 * the answer is null and there is no block (a row of noughts says nothing).
 */
const REPORTS_VIEW = {
  resource: { type: 'settings', id: 'accounting.reports' },
  action: 'view',
} as const;

interface Balance {
  readonly amount: number;
  readonly accounts: readonly string[];
}
interface Debt {
  readonly outstanding: number;
  readonly overdue: number;
}
export interface Finance {
  readonly currency: string;
  readonly date: string;
  readonly fiscalYear: { readonly name: string; readonly start: string };
  readonly cash: Balance;
  readonly bank: Balance;
  readonly receivable: Debt;
  readonly payable: Debt;
  readonly months: readonly FinanceMonth[];
}

const SCOPES = [
  'documents/salesInvoice',
  'documents/purchaseInvoice',
  'documents/paymentEntry',
  'documents/journalEntry',
];

/** The reports the figures open, resolved by route name so page permission still decides. */
const REPORTS = [
  { type: 'ledger', title: '', list: 'accountingGeneralLedger' },
  { type: 'receivable', title: '', list: 'accountingAgingReceivable' },
  { type: 'payable', title: '', list: 'accountingAgingPayable' },
];

/** Two by two until the block is wide enough for four in a row; the 1px gaps over the border colour are the rules. */
const FIGURES = 'grid grid-cols-2 gap-px border-y bg-border @xl:grid-cols-4';
const BOX = 'block min-h-23 min-w-0 bg-card px-4 py-3';

export function HomeFinance(): ReactElement | null {
  const reports = useCan(REPORTS_VIEW);
  return reports.can ? <FinanceBlock /> : null;
}

function FinanceBlock(): ReactElement | null {
  const { t, i18n } = useTranslation();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey, REPORTS),
    [routes, denied],
  );
  const read = useListData<{ data: Finance | null }>('accounting/homeFinance', {
    scopes: SCOPES,
    remember: true,
  });
  const data = read.data?.data;
  const currency = data?.currency ?? 'VND';
  const format = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        maximumFractionDigits: currency === 'VND' ? 0 : 2,
      }),
    [i18n.language, currency],
  );
  const title = t('homeDashboard.finance.title');
  const note = t('homeDashboard.finance.note', {
    unit: currency === 'VND' ? t('homeDashboard.finance.dong') : currency,
  });

  if (read.data && !data) return null;
  if (!data)
    return (
      <HomeBlock
        title={title}
        slot='home-finance'
        busy={!read.error}
        className='@container'
        note={note}
      >
        {read.error ? (
          <div className='flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm'>
            <p role='alert'>{t('homeDashboard.loadError')}</p>
            <Button
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={() => void read.reload()}
            >
              {t('homeDashboard.retry')}
            </Button>
          </div>
        ) : (
          // The same boxes at the same heights as the figures and the chart, so nothing moves when they come.
          <>
            <div className={FIGURES}>
              {[0, 1, 2, 3].map((at) => (
                <div key={at} className={BOX}>
                  <Skeleton className='h-4 w-20' />
                  <Skeleton className='mt-2 h-6 w-28 max-w-full' />
                </div>
              ))}
            </div>
            <div className='px-4 py-3'>
              {/* The legend takes a line of its own in a narrow block. */}
              <Skeleton className='h-57 w-full @md:h-51' />
            </div>
          </>
        )}
      </HomeBlock>
    );

  const ledger = links.listPath('ledger');
  const ledgerOf = (balance: Balance) =>
    ledger && balance.accounts.length
      ? `${ledger}?${new URLSearchParams({
          accounts: balance.accounts.join(','),
          from: data.fiscalYear.start,
          to: data.date,
        }).toString()}`
      : undefined;
  const overdue = (debt: Debt) =>
    debt.overdue > 0 ? (
      <span className='text-destructive'>
        {t('homeDashboard.finance.overdue', {
          amount: format.format(debt.overdue),
        })}
      </span>
    ) : (
      <span className='text-muted-foreground'>
        {t('homeDashboard.finance.notOverdue')}
      </span>
    );

  return (
    <HomeBlock
      title={title}
      slot='home-finance'
      className='@container'
      note={note}
    >
      <div className={FIGURES}>
        <Amount
          name='cash'
          label={t('homeDashboard.finance.cash')}
          value={format.format(data.cash.amount)}
          to={ledgerOf(data.cash)}
        />
        <Amount
          name='bank'
          label={t('homeDashboard.finance.bank')}
          value={format.format(data.bank.amount)}
          to={ledgerOf(data.bank)}
        />
        <Amount
          name='receivable'
          label={t('homeDashboard.finance.receivable')}
          value={format.format(data.receivable.outstanding)}
          hint={overdue(data.receivable)}
          to={links.listPath('receivable')}
        />
        <Amount
          name='payable'
          label={t('homeDashboard.finance.payable')}
          value={format.format(data.payable.outstanding)}
          hint={overdue(data.payable)}
          to={links.listPath('payable')}
        />
      </div>
      <FinanceChart
        months={data.months}
        year={data.fiscalYear.name}
        currency={currency}
      />
    </HomeBlock>
  );
}

function Amount({
  name,
  label,
  value,
  hint,
  to,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly hint?: ReactNode;
  readonly to: string | undefined;
}): ReactElement {
  const body = (
    <>
      <span className='block text-sm text-muted-foreground'>{label}</span>
      <span className='block font-heading text-lg font-semibold break-all tabular-nums'>
        {value}
      </span>
      {hint ? <span className='block text-xs'>{hint}</span> : null}
    </>
  );
  return to ? (
    <Link
      to={to}
      data-figure={name}
      className={cn(
        BOX,
        'outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
      )}
    >
      {body}
    </Link>
  ) : (
    <div data-figure={name} className={BOX}>
      {body}
    </div>
  );
}
