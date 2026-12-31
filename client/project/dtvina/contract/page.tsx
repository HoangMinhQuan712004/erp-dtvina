import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Handshake, Plus } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';

import { ChoiceCombobox } from '#components/choice-combobox';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { useViewText } from '../../../pages/stock/view-parts.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ContractExcelButton } from './excel-button.js';
import { CONTRACT_KEY, CONTRACT_PATH } from './model.js';
import {
  CONTRACTS_API,
  contractsShown,
  isSigned,
  MONEY_SCOPES,
  MONEY_STATES,
  sumOf,
  type ContractRow,
} from './money.js';
import { ContractStatus } from './status.js';

const STATUSES = ['draft', 'approved', 'cancelled'] as const;
const FIGURES = ['total', 'paid', 'owed'] as const;
const NUMBER = 'text-right tabular-nums';

/** Hợp đồng: each with what it is worth, what was collected on its orders and what is still to collect, and the sums of those shown. */
export default function ContractPage(): ReactElement {
  const { t } = useTranslation();
  const { money } = useViewText();
  const search = usePageSearch();
  const [params, setParams] = useSearchParams();
  const create = useDocumentCan(CONTRACT_KEY, 'create').can;
  const read = useListData<{ data: readonly ContractRow[] }>(CONTRACTS_API, {
    keepPreviousData: true,
    scopes: MONEY_SCOPES,
  });
  const all = read.data?.data;
  const filter = {
    q: params.get('q') ?? '',
    customer: params.get('customer') ?? '',
    status: params.get('status') ?? '',
    money: params.get('money') ?? '',
  };
  const set = (name: keyof typeof filter, value: string): void =>
    setParams(
      (held) => {
        const next = new URLSearchParams(held);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  const rows = all && contractsShown(all, filter);
  const sums = rows && sumOf(rows);
  const word = (key: string): string => t(`dtvContract.list.${key}`);
  const field = (name: string): string => t(`dtvContract.fields.${name}`);
  const add = <Link to={{ pathname: `${CONTRACT_PATH}/new`, search }} />;
  const number = (row: ContractRow): ReactElement => (
    <Link
      to={{
        pathname: `${CONTRACT_PATH}/${encodeURIComponent(row.id)}`,
        search,
      }}
      className='font-medium text-primary tabular-nums hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
    >
      {row.number ?? row.title}
    </Link>
  );
  const owing = (row: ContractRow): string =>
    cn(row.money?.owed && 'font-semibold');
  // A dash, for nothing is owed on it: not nought, which is a contract paid in full.
  const figure = (value: number | null | undefined): string =>
    value === null ? '–' : money(value);
  return (
    <PageContainer className='space-y-4' data-slot='dtv-contracts'>
      <PageHeader
        title={t('dtvContract.title')}
        icon={Handshake}
        tone='orange'
        actions={rows ? <ContractExcelButton rows={rows} /> : undefined}
        primaryAction={
          create
            ? { label: t('dtvContract.new'), icon: Plus, render: add }
            : undefined
        }
      />
      <div className='flex flex-wrap items-center gap-2'>
        <Input
          type='search'
          aria-label={t('dtvContract.search')}
          placeholder={t('dtvContract.search')}
          className='w-full sm:w-72'
          value={filter.q}
          onChange={(event) => set('q', event.target.value)}
        />
        <ChoiceCombobox
          label={field('customerId')}
          value={filter.customer}
          options={[
            ...new Map(
              (all ?? []).flatMap((row) =>
                row.customerId ? [[row.customerId, row.customerName]] : [],
              ),
            ),
          ]
            .map(([value, label]) => ({ value, label }))
            .sort((a, b) => a.label.localeCompare(b.label, 'vi'))}
          placeholder={word('anyCustomer')}
          clearable
          className='w-full sm:w-60'
          onChange={(value) => set('customer', value)}
        />
        <ChoiceCombobox
          label={t('documents.columns.status')}
          value={filter.status}
          options={STATUSES.map((value) => ({
            value,
            label:
              value === 'approved'
                ? t('dtvContract.signed')
                : t(`docs.statuses.${value}`),
          }))}
          placeholder={word('anyStatus')}
          clearable
          className='w-full sm:w-44'
          onChange={(value) => set('status', value)}
        />
        {all?.some((row) => row.money) ? (
          <SegmentedButtons
            ariaLabel={word('money')}
            value={filter.money || 'all'}
            options={['all', ...MONEY_STATES].map((value) => ({
              value,
              label: word(value),
            }))}
            onChange={(value) => set('money', value === 'all' ? '' : value)}
          />
        ) : null}
      </div>
      {read.error && !all ? (
        <EmptyState
          icon={Handshake}
          tone='orange'
          title={word('failed')}
          action={
            <Button type='button' variant='outline' onClick={read.reload}>
              {word('retry')}
            </Button>
          }
        />
      ) : !rows ? (
        <Skeleton className='h-96 w-full rounded-xl' />
      ) : !rows.length ? (
        <EmptyState
          icon={Handshake}
          tone='orange'
          title={all?.length ? word('noMatch') : t('dtvContract.empty')}
          description={all?.length ? undefined : t('dtvContract.emptyHint')}
          action={
            create && !all?.length ? (
              <Button
                nativeButton={false}
                className='pointer-coarse:min-h-11'
                render={add}
              >
                <Plus aria-hidden />
                {t('dtvContract.new')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {sums ? (
            <dl className='grid grid-cols-3 gap-2 rounded-lg border bg-card p-3 text-sm md:hidden'>
              {FIGURES.map((key) => (
                <div key={key} className='min-w-0'>
                  <dt className='text-xs text-muted-foreground'>
                    {t(`dtvContract.money.${key}`)}
                  </dt>
                  <dd className='font-semibold break-words tabular-nums'>
                    {figure(sums[key])}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <ul className='grid gap-2 md:hidden'>
            {rows.map((row) => (
              <li
                key={row.id}
                className='grid gap-1 rounded-lg border bg-card p-3 text-sm'
              >
                <span className='flex items-center justify-between gap-2'>
                  {number(row)}
                  <ContractStatus status={row.status} />
                </span>
                <span>{row.title}</span>
                <span className='text-muted-foreground'>
                  {row.customerName}
                </span>
                {row.money ? (
                  <span className='grid grid-cols-3 gap-2 text-muted-foreground'>
                    {FIGURES.map((key) => (
                      <span key={key} className='min-w-0'>
                        <small className='block text-xs'>
                          {t(`dtvContract.money.${key}`)}
                        </small>
                        <span className='break-words text-foreground tabular-nums'>
                          {figure(row.money?.[key])}
                        </span>
                      </span>
                    ))}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className='hidden rounded-lg border bg-card md:block'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('documents.columns.number')}</TableHead>
                  <TableHead>{field('title')}</TableHead>
                  <TableHead>{field('customerId')}</TableHead>
                  <TableHead>{field('signDate')}</TableHead>
                  <TableHead>{field('endDate')}</TableHead>
                  {sums
                    ? FIGURES.map((key) => (
                        <TableHead key={key} className={NUMBER}>
                          {t(`dtvContract.money.${key}`)}
                        </TableHead>
                      ))
                    : null}
                  <TableHead>{t('documents.columns.status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{number(row)}</TableCell>
                    <TableCell className='min-w-40 whitespace-normal'>
                      {row.title}
                    </TableCell>
                    <TableCell className='min-w-36 whitespace-normal'>
                      {row.customerName}
                    </TableCell>
                    <TableCell className='tabular-nums'>
                      {dayText(row.signDate ?? '')}
                    </TableCell>
                    <TableCell className='tabular-nums'>
                      {dayText(row.endDate ?? '')}
                    </TableCell>
                    {sums ? (
                      <>
                        <TableCell className={NUMBER}>
                          {money(row.money?.total)}
                        </TableCell>
                        <TableCell className={NUMBER}>
                          {money(row.money?.paid)}
                        </TableCell>
                        <TableCell className={cn(NUMBER, owing(row))}>
                          {figure(row.money?.owed)}
                        </TableCell>
                      </>
                    ) : null}
                    <TableCell>
                      <ContractStatus status={row.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              {sums ? (
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={5}>
                      {t('dtvContract.list.sum', {
                        count: rows.filter(isSigned).length,
                      })}
                    </TableCell>
                    {FIGURES.map((key) => (
                      <TableCell key={key} className={NUMBER}>
                        {figure(sums[key])}
                      </TableCell>
                    ))}
                    <TableCell />
                  </TableRow>
                </TableFooter>
              ) : null}
            </Table>
          </div>
        </>
      )}
      {/* The drawers of a new contract and of one contract. */}
      <Outlet />
    </PageContainer>
  );
}
