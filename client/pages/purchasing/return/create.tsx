import { useTranslation } from '@nocobase/i18n/client';
import { Search as SearchIcon, Undo2 } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useVisibleDescription } from '#lib/visible-type';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { textOf } from '../../catalogs/form-model.js';
import { PurchaseCreateDrawer } from '../create-drawer.js';
import { useSettled } from '../shared-hooks.js';
import { ReturnForm } from './form.js';
import {
  draftOfSource,
  INVOICE_PATH,
  newReturnPath,
  onScreen,
  returnBody,
  RETURNS_PATH,
  type ReturnSource,
  type ReturnType,
} from './model.js';

interface Found {
  readonly items: readonly Record<string, unknown>[];
  readonly refs?: {
    readonly catalogs?: Readonly<
      Record<string, Readonly<Record<string, { readonly name?: string }>>>
    >;
  };
}

/** The approved receipts or invoices of a search, to pick the one the goods came with. */
function SourceList({
  type,
  q,
}: {
  readonly type: ReturnType;
  readonly q: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const read = useListData<{ data: Found }>(
    `documents/${type}/records?${new URLSearchParams({
      filter: JSON.stringify([
        {
          field: 'status',
          op: 'in',
          value: ['approved', 'active', 'completed'],
        },
      ]),
      sort: '-createdAt',
      limit: '30',
      ...(q ? { q } : {}),
    }).toString()}`,
    { keepPreviousData: true },
  );
  if (!read.data && !read.error) return <Skeleton className='h-24 w-full' />;
  const rows = (read.data?.data.items ?? []).filter(
    (row) => row.isReturn !== true,
  );
  const supplier = (row: Record<string, unknown>): string =>
    textOf(row.supplierName) ||
    textOf(
      read.data?.data.refs?.catalogs?.supplier?.[textOf(row.supplier)]?.name,
    );
  const kept = new URLSearchParams(params);
  kept.delete('returnType');
  kept.delete('returnOf');
  return (
    <section className='grid gap-2'>
      <h3 className='text-14 font-semibold'>
        {t(`purchasingReturns.pick.${type}`)}
      </h3>
      {rows.length ? (
        <ul className='divide-y rounded-lg border' data-slot={`pick-${type}`}>
          {rows.map((row) => {
            const [pathname = '', query = ''] = newReturnPath(
              type,
              textOf(row.id),
            ).split('?');
            const search = new URLSearchParams(kept);
            for (const [name, value] of new URLSearchParams(query))
              search.set(name, value);
            return (
              <li key={textOf(row.id)}>
                <Link
                  to={{ pathname, search: `?${search}` }}
                  className='flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-3 py-2 text-13 hover:bg-muted'
                >
                  <span className='font-semibold tabular-nums'>
                    {textOf(row.number)}
                  </span>
                  <span className='min-w-0 flex-1 truncate'>
                    {supplier(row)}
                  </span>
                  <span className='text-muted-foreground tabular-nums'>
                    {row.postingDate
                      ? dayText(textOf(row.postingDate).slice(0, 10))
                      : ''}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className='text-13 text-muted-foreground'>
          {t('purchasingReturns.pick.empty')}
        </p>
      )}
    </section>
  );
}

function PlainDrawer({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <RouteDrawer
      title={t('purchasingReturns.newTitle')}
      className={DRAWER_WIDTH.invoice}
    >
      <div className='grid content-start gap-4' data-slot='return-pick'>
        {children}
      </div>
    </RouteDrawer>
  );
}

/** "Lập phiếu trả": first the document the goods came with. */
function PickSource(): ReactElement {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const receipts = useDocumentCan('purchaseReceipt', 'create').can;
  const invoices = useDocumentCan('purchaseInvoice', 'create').can;
  return (
    <PlainDrawer>
      <p className='text-13 text-muted-foreground'>
        {t('purchasingReturns.pick.text')}
      </p>
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={t('purchasingReturns.pick.search')}
          aria-label={t('purchasingReturns.pick.search')}
          className='pointer-coarse:min-h-11'
        />
      </InputGroup>
      {receipts ? <SourceList type='purchaseReceipt' q={q} /> : null}
      {invoices ? <SourceList type='purchaseInvoice' q={q} /> : null}
    </PlainDrawer>
  );
}

/** Nothing can be returned from the document: why, and where to go instead. */
function Blocked({ source }: { readonly source: ReturnSource }): ReactElement {
  const { t } = useTranslation();
  return (
    <PlainDrawer>
      <Alert>
        <AlertTitle>
          {!source.canCreate
            ? t('purchasingReturns.pick.denied')
            : source.reason === 'PURCHASING_RETURN_INVOICED'
              ? t('purchasingReturns.pick.invoiced', {
                  number: source.number ?? '',
                })
              : t(`docs.errors.${source.reason ?? ''}`, {
                  number: source.number ?? '',
                  defaultValue: t('purchasingReturns.form.cannot'),
                })}
        </AlertTitle>
      </Alert>
      {source.reason === 'PURCHASING_RETURN_INVOICED' ? (
        <ul className='grid gap-2 text-13'>
          {source.invoices.map((invoice) => (
            <li key={invoice.id}>
              <Link
                to={newReturnPath('purchaseInvoice', invoice.id)}
                className='font-medium text-primary underline-offset-4 hover:underline'
              >
                {t('purchasingReturns.pick.fromInvoice', {
                  number: invoice.number ?? '',
                })}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link
          to={`${source.type === 'purchaseInvoice' ? INVOICE_PATH : '/purchasing/purchase-receipts'}/${encodeURIComponent(source.id)}`}
          className='text-13 font-medium text-primary underline-offset-4 hover:underline'
        >
          {source.number}
        </Link>
      )}
    </PlainDrawer>
  );
}

function NewReturn({
  type,
  id,
}: {
  readonly type: ReturnType;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = useVisibleDescription(type, described.data?.data);
  const read = useListData<{ data: ReturnSource }>(
    `purchasing/returns/source?${new URLSearchParams({ type, id }).toString()}`,
  );
  const source = read.data?.data;
  const [refused, setRefused] = useState(false);
  const oneDate = useFeatureOff('fullEntry');
  if (read.error)
    return (
      <PlainDrawer>
        <Alert variant='destructive'>
          <AlertTitle>{t('purchasingReturns.pick.loadFailed')}</AlertTitle>
        </Alert>
      </PlainDrawer>
    );
  if (source && (!source.canReturn || !source.canCreate))
    return <Blocked source={source} />;
  return (
    <PurchaseCreateDrawer
      typeKey={type}
      listPath={`${RETURNS_PATH}/${type}`}
      icon={Undo2}
      tone='amber'
      eyebrow={t('purchasingReturns.kind')}
      title={t('purchasingReturns.newTitle')}
      description={description}
      initial={undefined}
      initialDraft={source ? draftOfSource(source) : undefined}
      body={(_made, draft) => returnBody(source!, draft, oneDate)}
      onScreen={onScreen}
      confirm={{
        label: t(`approval.submit.${source?.submitLabel ?? 'confirm'}`),
        disabled: refused,
        inBarOnPhone: true,
      }}
    >
      {(form) => (
        <ReturnForm
          source={source!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          bar={form.bar}
          idPrefix='purchase-return-new'
          onRefused={setRefused}
        />
      )}
    </PurchaseCreateDrawer>
  );
}

/** A new return: of the document the address names, or first picking it. */
export function ReturnCreatePage(): ReactElement {
  const [params] = useSearchParams();
  const type = params.get('returnType');
  const id = params.get('returnOf');
  if (!id || (type !== 'purchaseReceipt' && type !== 'purchaseInvoice'))
    return <PickSource />;
  return <NewReturn key={`${type}-${id}`} type={type} id={id} />;
}
