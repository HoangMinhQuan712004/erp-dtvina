import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  HandCoinsIcon,
  LandmarkIcon,
  PlusIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocumentRecord } from '#components/document-list';
import { DataTable } from '#components/data-table';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { resolveDocumentLinks } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import { Tile } from './block.js';

/**
 * The bank step of the first setup (state 2 of `storage/ui-workflow/vong-3/trang-chu/p2/`): the company's own bank accounts
 * added so far in a table, the button that adds one, and the pages where an account can be chosen at once. Only accounts of
 * the company are listed (`isCompanyAccount`): the customers' and suppliers' are not what this step is for.
 */
const PATH = `documents/bankAccount/records?${new URLSearchParams({
  filter: JSON.stringify([
    { field: 'isCompanyAccount', op: 'eq', value: true },
  ]),
  limit: '20',
}).toString()}`;

interface Page {
  readonly items: readonly DocumentRecord[];
  readonly refs?: {
    readonly catalogs?: Readonly<
      Record<string, Readonly<Record<string, { readonly name: string | null }>>>
    >;
  };
}

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** Where an account can be chosen straight away: pages of the application, each shown only when the person may open it. */
const CHOOSE_AT = [
  { type: 'paymentEntry', label: 'receipt' },
  { type: 'paymentEntryPay', label: 'payment' },
  { type: 'bankStatement', label: 'statement' },
] as const;

/** The sketch gives each place its own icon (`trang-chu/p2/2-thiet-lap-buoc-2-1440.png`). */
const PLACE_ICON: Readonly<Record<string, LucideIcon>> = {
  receipt: HandCoinsIcon,
  payment: WalletIcon,
  statement: LandmarkIcon,
};

const STEP_PAGES = [
  { type: 'paymentEntry', title: '', list: 'accountingPaymentEntries' },
  { type: 'paymentEntryPay', title: '', list: 'accountingPaymentEntries' },
  { type: 'bankStatement', title: '', list: 'accountingBankStatements' },
];

export function BankStep({
  onAdd,
}: {
  readonly onAdd: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey, STEP_PAGES),
    [routes, denied],
  );
  const read = useListData<{ data: Page }>(PATH, {
    scopes: ['documents/bankAccount'],
    remember: true,
  });
  const page = read.data?.data;
  const rows = useMemo(() => page?.items ?? [], [page]);
  const named = useCallback(
    (catalog: string, id: unknown): string => {
      const key = text(id);
      return page?.refs?.catalogs?.[catalog]?.[key]?.name ?? key;
    },
    [page],
  );
  const columns = useMemo<ColumnDef<DocumentRecord>[]>(
    () => [
      {
        id: 'name',
        header: t('homeSetup.bank.name'),
        accessorFn: (row) => text(row.name),
        meta: { label: t('homeSetup.bank.name'), wrap: true, minWidth: 160 },
      },
      {
        id: 'bank',
        header: t('homeSetup.bank.bank'),
        accessorFn: (row) => named('bank', row.bank),
        meta: { label: t('homeSetup.bank.bank'), wrap: true, minWidth: 120 },
      },
      {
        id: 'number',
        header: t('homeSetup.bank.number'),
        accessorFn: (row) => text(row.bankAccountNo),
        meta: { label: t('homeSetup.bank.number'), minWidth: 120 },
      },
      {
        id: 'ledger',
        header: t('homeSetup.bank.ledger'),
        accessorFn: (row) => named('account', row.companyAccount),
        meta: { label: t('homeSetup.bank.ledger'), wrap: true, minWidth: 140 },
      },
    ],
    [t, named],
  );
  // A phone shows each account as a card: the account's name leads, the bank, number and ledger account under it, each
  // named (components.md, "Phone lists give renderCard").
  const renderCard = useCallback(
    (row: { readonly original: DocumentRecord }) => {
      const lines = [
        ['bank', t('homeSetup.bank.bank'), named('bank', row.original.bank)],
        [
          'number',
          t('homeSetup.bank.number'),
          text(row.original.bankAccountNo),
        ],
        [
          'ledger',
          t('homeSetup.bank.ledger'),
          named('account', row.original.companyAccount),
        ],
      ].filter(([, , value]) => value !== '');
      return (
        <div className='flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm'>
          <span className='text-16 font-semibold break-words'>
            {text(row.original.name)}
          </span>
          {lines.map(([key, label, value]) => (
            <span key={key} className='flex items-baseline gap-3'>
              <span className='w-20 shrink-0 text-xs text-muted-foreground'>
                {label}
              </span>
              <span className='min-w-0 flex-1 break-words'>{value}</span>
            </span>
          ))}
        </div>
      );
    },
    [t, named],
  );
  const add = (
    <Button className='pointer-coarse:h-11' onClick={onAdd}>
      <PlusIcon aria-hidden />
      {t('homeSetup.bank.add')}
    </Button>
  );
  const chooseAt = CHOOSE_AT.flatMap((place) => {
    const to = links.listPath(place.type);
    return to ? [{ ...place, to }] : [];
  });
  return (
    <div data-slot='home-setup-bank' className='my-4 flex flex-col gap-3'>
      <div className='min-w-0 rounded-lg border'>
        <p className='flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold'>
          {t('homeSetup.bank.added')}
          <span className='rounded-full bg-muted px-2 text-xs tabular-nums'>
            {rows.length}
          </span>
        </p>
        <DataTable<DocumentRecord>
          tableId={null}
          tableLabel={t('homeSetup.bank.added')}
          columns={columns}
          data={rows}
          getRowId={(row) => String(row.id)}
          loading={!page && !read.error}
          renderCard={renderCard}
          emptyState={
            <div>
              {/* The sketch keeps the column heads over the empty row (the table itself draws none with no rows). */}
              <div
                aria-hidden
                className='hidden grid-cols-4 gap-3 border-b bg-muted/50 px-3 py-2 text-xs font-semibold text-muted-foreground sm:grid'
              >
                <span>{t('homeSetup.bank.name')}</span>
                <span>{t('homeSetup.bank.bank')}</span>
                <span>{t('homeSetup.bank.number')}</span>
                <span>{t('homeSetup.bank.ledger')}</span>
              </div>
              <div className='flex flex-wrap items-center justify-between gap-3 px-3 py-4'>
                <p className='text-sm text-muted-foreground'>
                  {t('homeSetup.bank.none')}
                </p>
                {add}
              </div>
            </div>
          }
        />
      </div>
      {rows.length ? <div className='self-start'>{add}</div> : null}
      {chooseAt.length ? (
        <p className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
          {t('homeSetup.bank.chooseAt')}
          {chooseAt.map((place) => (
            <Link
              key={place.label}
              to={place.to}
              className='inline-flex min-h-8 items-center gap-1.5 rounded-md border bg-card px-2 text-foreground outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
            >
              <Tile icon={PLACE_ICON[place.label] ?? PlusIcon} size='sm' />
              {t(`homeSetup.bank.at.${place.label}`)}
            </Link>
          ))}
        </p>
      ) : null}
    </div>
  );
}
