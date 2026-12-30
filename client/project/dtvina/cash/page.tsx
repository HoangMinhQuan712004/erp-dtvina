import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, Landmark, Lock, Wallet } from 'lucide-react';
import { lazy, Suspense, useState, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { useMoneySide } from '#hooks/use-money-side';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  linePath,
  PERIODS,
  spanOf,
  sumOf,
  type BookLine,
  type CashBook,
  type Fund,
} from './model.js';
import { COLLECT_PATH, PAY_PATH, PAYMENT } from './paths.js';

const AddAccount = lazy(() => import('../../../pages/home/setup-add.js'));

/** Sổ quỹ: what each fund held, took in, paid out and holds, and the papers that moved it. The period and the fund are in the address. */
export default function CashBookPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const create = useDocumentCan(PAYMENT, 'create').can;
  const collects = useMoneySide('collect') && create;
  const pays = useMoneySide('pay') && create;
  const mayAdd = useDocumentCan('bankAccount', 'create').can;
  const asked = params.get('period');
  const period = PERIODS.find((one) => one === asked) ?? 'month';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const fund = params.get('fund') ?? '';
  const span = spanOf(period, companyToday(), from, to);
  const set = (next: Readonly<Record<string, string>>): void =>
    setParams(
      (held) => {
        const all = new URLSearchParams(held);
        for (const [name, value] of Object.entries(next))
          if (value) all.set(name, value);
          else all.delete(name);
        return all;
      },
      { replace: true },
    );
  const read = useListData<{ data: CashBook }>(
    buildListPath('dtv/cash/book', { ...span, fund }),
    {
      active: Boolean(span),
      keepPreviousData: true,
      scopes: [`documents/${PAYMENT}`],
    },
  );
  const book = read.data?.data;
  const denied =
    (read.error as { reason?: string } | undefined)?.reason === 'ACTION_DENIED';
  const money = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const nameOf = (one: Pick<Fund, 'id' | 'name'>): string =>
    one.id === 'cash'
      ? t('dtvCash.cash')
      : (one.name ?? t('dtvCash.unnamedBank'));
  const funds = book?.funds ?? [];
  const shown = sumOf(funds.filter((one) => !fund || one.id === fund));

  return (
    <PageContainer className='space-y-4' data-slot='dtv-cash-book'>
      <PageHeader
        title={t('dtvCash.title')}
        icon={BookOpenText}
        tone='green'
        actions={
          <>
            {mayAdd && !denied ? (
              <Button
                type='button'
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={() => setAdding(true)}
              >
                <Landmark aria-hidden />
                {t('dtvCash.addAccount')}
              </Button>
            ) : null}
            {pays ? (
              <Button
                variant='outline'
                nativeButton={false}
                className='pointer-coarse:min-h-11'
                render={<Link to={`${PAY_PATH}/new`} />}
              >
                {t('dtvCash.pay')}
              </Button>
            ) : null}
            {collects ? (
              <Button
                nativeButton={false}
                className='pointer-coarse:min-h-11'
                render={<Link to={`${COLLECT_PATH}/new`} />}
              >
                {t('dtvCash.collect')}
              </Button>
            ) : null}
          </>
        }
      />
      {denied ? (
        <EmptyState
          icon={Lock}
          tone='green'
          title={t('dtvCash.denied')}
          description={t('dtvCash.deniedHint')}
        />
      ) : (
        <>
          <div className='flex flex-wrap items-center gap-2'>
            <SegmentedButtons
              ariaLabel={t('dtvCash.period')}
              value={period}
              options={PERIODS.map((value) => ({
                value,
                label: t(`dtvCash.periods.${value}`),
              }))}
              onChange={(next) =>
                set({
                  period: next,
                  from: next === 'range' ? (span?.from ?? '') : '',
                  to: next === 'range' ? (span?.to ?? '') : '',
                })
              }
            />
            {period === 'range' ? (
              <>
                <DatePicker
                  className='w-48'
                  value={from}
                  onChange={(value) => set({ from: value })}
                  label={t('dtvCash.from')}
                  prefix={t('dtvCash.from')}
                />
                <DatePicker
                  className='w-48'
                  value={to}
                  onChange={(value) => set({ to: value })}
                  label={t('dtvCash.to')}
                  prefix={t('dtvCash.to')}
                />
              </>
            ) : null}
          </div>
          {!span ? (
            <p role='alert' className='text-sm text-destructive'>
              {t('dtvCash.wrongDays')}
            </p>
          ) : read.error ? (
            <EmptyState
              icon={BookOpenText}
              tone='green'
              title={t('dtvCash.failed')}
              action={
                <Button type='button' variant='outline' onClick={read.reload}>
                  {t('dtvCash.retry')}
                </Button>
              }
            />
          ) : !book ? (
            <Skeleton className='h-96 w-full rounded-xl' />
          ) : (
            <>
              <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'>
                {funds.length > 1 ? (
                  <FundCard
                    icon={BookOpenText}
                    name={t('dtvCash.allFunds')}
                    figures={sumOf(funds)}
                    chosen={!fund}
                    money={money}
                    onChoose={() => set({ fund: '' })}
                  />
                ) : null}
                {funds.map((one) => (
                  <FundCard
                    key={one.id}
                    icon={one.id === 'cash' ? Wallet : Landmark}
                    name={nameOf(one)}
                    note={one.accountNo ?? undefined}
                    figures={one}
                    chosen={fund === one.id || funds.length === 1}
                    money={money}
                    onChoose={() => set({ fund: one.id })}
                  />
                ))}
              </div>
              <Lines
                book={book}
                opening={shown.opening}
                totals={shown}
                span={span}
                fundName={(id) =>
                  nameOf(
                    funds.find((one) => one.id === id) ?? { id, name: null },
                  )
                }
                withFund={!fund && funds.length > 1}
                money={money}
              />
            </>
          )}
        </>
      )}
      {adding ? (
        <Suspense fallback={null}>
          <AddAccount
            target='bankAccount'
            onClose={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              read.reload();
            }}
          />
        </Suspense>
      ) : null}
    </PageContainer>
  );
}

type Figures = Pick<Fund, 'opening' | 'in' | 'out' | 'closing'>;

function FundCard({
  icon,
  name,
  note,
  figures,
  chosen,
  money,
  onChoose,
}: {
  readonly icon: typeof Wallet;
  readonly name: string;
  readonly note?: string;
  readonly figures: Figures;
  readonly chosen: boolean;
  readonly money: (value: number) => string;
  readonly onChoose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type='button'
      aria-pressed={chosen}
      onClick={onChoose}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3 text-left outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50',
        chosen && 'border-primary ring-1 ring-primary',
      )}
    >
      <span className='flex items-center gap-2 text-sm'>
        <IconTile icon={icon} tone='green' size={24} />
        <span className='min-w-0 font-medium break-words'>{name}</span>
        {note ? (
          <span className='ml-auto text-xs text-muted-foreground tabular-nums'>
            {note}
          </span>
        ) : null}
      </span>
      <span>
        <span className='block text-xs text-muted-foreground'>
          {t('dtvCash.closing')}
        </span>
        <b
          className={cn(
            'font-heading text-xl tabular-nums',
            figures.closing < 0 && 'text-destructive',
          )}
        >
          {money(figures.closing)}
        </b>
      </span>
      <span className='grid grid-cols-3 gap-2 text-xs text-muted-foreground'>
        {(['opening', 'in', 'out'] as const).map((key) => (
          <span key={key} className='min-w-0'>
            {t(`dtvCash.${key}`)}
            <span className='block font-medium break-words text-foreground tabular-nums'>
              {money(figures[key])}
            </span>
          </span>
        ))}
      </span>
    </button>
  );
}

function Lines({
  book,
  opening,
  totals,
  span,
  fundName,
  withFund,
  money,
}: {
  readonly book: CashBook;
  readonly opening: number;
  readonly totals: Figures;
  readonly span: { readonly from: string; readonly to: string };
  readonly fundName: (id: string) => string;
  readonly withFund: boolean;
  readonly money: (value: number) => string;
}): ReactElement {
  const { t } = useTranslation();
  const number = (line: BookLine): ReactElement => {
    const to = linePath(line);
    const text = line.number ?? t('dtvCash.noNumber');
    return to ? (
      <Link
        to={to}
        className='font-medium text-primary tabular-nums hover:underline pointer-coarse:py-2'
      >
        {text}
      </Link>
    ) : (
      <span className='font-medium tabular-nums'>{text}</span>
    );
  };
  const what = (line: BookLine): string =>
    [line.papers.join(', '), line.remarks].filter(Boolean).join('. ');
  const before = withFund ? 5 : 4;
  return (
    <section data-slot='dtv-cash-lines' className='space-y-2'>
      {book.more ? (
        <p className='text-13 text-muted-foreground'>
          {t('dtvCash.more', { value: book.lines.length })}
        </p>
      ) : null}
      <div className='hidden overflow-x-auto rounded-xl border bg-card md:block'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('dtvCash.columns.date')}</TableHead>
              <TableHead>{t('dtvCash.columns.number')}</TableHead>
              <TableHead>{t('dtvCash.columns.party')}</TableHead>
              <TableHead>{t('dtvCash.columns.papers')}</TableHead>
              {withFund ? (
                <TableHead>{t('dtvCash.columns.fund')}</TableHead>
              ) : null}
              <TableHead className='text-right'>{t('dtvCash.in')}</TableHead>
              <TableHead className='text-right'>{t('dtvCash.out')}</TableHead>
              <TableHead className='text-right'>
                {t('dtvCash.columns.balance')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className='bg-muted/50 font-medium'>
              <TableCell colSpan={before + 2}>
                {t('dtvCash.openingOn', { date: dayText(span.from) })}
              </TableCell>
              <TableCell className='text-right tabular-nums'>
                {money(opening)}
              </TableCell>
            </TableRow>
            {book.lines.map((line) => (
              <TableRow key={line.key}>
                <TableCell className='tabular-nums'>
                  {dayText(line.date)}
                </TableCell>
                <TableCell>{number(line)}</TableCell>
                <TableCell className='whitespace-normal'>
                  {line.party}
                </TableCell>
                <TableCell className='whitespace-normal'>
                  {what(line)}
                </TableCell>
                {withFund ? <TableCell>{fundName(line.fund)}</TableCell> : null}
                <TableCell className='text-right tabular-nums'>
                  {line.in ? money(line.in) : null}
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  {line.out ? money(line.out) : null}
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  {money(line.balance)}
                </TableCell>
              </TableRow>
            ))}
            <TableRow className='bg-muted/50 font-semibold'>
              <TableCell colSpan={before}>
                {t('dtvCash.closingOn', { date: dayText(span.to) })}
              </TableCell>
              <TableCell className='text-right tabular-nums'>
                {money(totals.in)}
              </TableCell>
              <TableCell className='text-right tabular-nums'>
                {money(totals.out)}
              </TableCell>
              <TableCell className='text-right tabular-nums'>
                {money(totals.closing)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <ul className='space-y-2 md:hidden'>
        {book.lines.map((line) => (
          <li
            key={line.key}
            className='grid gap-1 rounded-lg border bg-card px-3 py-2 text-sm'
          >
            <span className='flex items-center justify-between gap-3'>
              {number(line)}
              <b
                className={cn(
                  'tabular-nums',
                  line.in ? 'text-tone-green-foreground' : 'text-destructive',
                )}
              >
                {line.in ? `+${money(line.in)}` : `−${money(line.out)}`}
              </b>
            </span>
            <span>{line.party}</span>
            <span className='text-muted-foreground'>{what(line)}</span>
            <span className='flex justify-between gap-3 text-xs text-muted-foreground'>
              <span>
                {[dayText(line.date), withFund ? fundName(line.fund) : '']
                  .filter(Boolean)
                  .join(', ')}
              </span>
              <span className='tabular-nums'>
                {t('dtvCash.left', { value: money(line.balance) })}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {book.lines.length ? null : (
        <p className='py-4 text-center text-sm text-muted-foreground'>
          {t('dtvCash.empty')}
        </p>
      )}
    </section>
  );
}
