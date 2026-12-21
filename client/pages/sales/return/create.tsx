import { useTranslation } from '@nocobase/i18n/client';
import { Search as SearchIcon, Undo2 } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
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

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { textOf } from '../../catalogs/form-model.js';
import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { useSettled } from '../../purchasing/shared-hooks.js';
import { SalesReturnForm } from './form.js';
import {
  DELIVERY_PATH,
  draftOfSource,
  INVOICE_PATH,
  newReturnPath,
  onScreen,
  recordPath,
  returnBody,
  type ReturnSource,
  type ReturnType,
} from './model.js';

interface Found {
  readonly items: readonly Record<string, unknown>[];
}

/** The approved notes or invoices of a search, to pick the one the goods left with. */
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
        { field: 'status', op: 'in', value: ['approved', 'active', 'completed'] },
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
  const kept = new URLSearchParams(params);
  kept.delete('returnType');
  kept.delete('returnOf');
  return (
    <section className='grid gap-2'>
      <h3 className='text-14 font-semibold'>{t(`sales.returns.pick.${type}`)}</h3>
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
                    {textOf(row.customerName)}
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
          {t('sales.returns.pick.empty')}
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
    <RouteDrawer title={t('sales.returns.newTitle')} className={DRAWER_WIDTH.invoice}>
      <div className='grid content-start gap-4' data-slot='return-pick'>
        {children}
      </div>
    </RouteDrawer>
  );
}

/** "Lập phiếu trả": first the document the goods left with. */
function PickSource(): ReactElement {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const notes = useDocumentCan('deliveryNote', 'create').can;
  const invoices = useDocumentCan('salesInvoice', 'create').can;
  return (
    <PlainDrawer>
      <p className='text-13 text-muted-foreground'>{t('sales.returns.pick.text')}</p>
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={t('sales.returns.pick.search')}
          aria-label={t('sales.returns.pick.search')}
          className='pointer-coarse:min-h-11'
        />
      </InputGroup>
      {notes ? <SourceList type='deliveryNote' q={q} /> : null}
      {invoices ? <SourceList type='salesInvoice' q={q} /> : null}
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
            ? t('sales.returns.pick.denied')
            : t(`docs.errors.${source.reason ?? ''}`, {
                number: source.number ?? '',
                defaultValue: t('sales.returns.form.cannot'),
              })}
        </AlertTitle>
      </Alert>
      <Link
        to={recordPath(source.type, source.id)}
        className='text-13 font-medium text-primary underline-offset-4 hover:underline'
      >
        {source.number}
      </Link>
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
    `sales/returns/source?${new URLSearchParams({ type, id }).toString()}`,
  );
  const source = read.data?.data;
  const initialDraft = useMemo(
    () => (source ? draftOfSource(source) : undefined),
    [source],
  );
  if (read.error)
    return (
      <PlainDrawer>
        <Alert variant='destructive'>
          <AlertTitle>{t('sales.returns.pick.loadFailed')}</AlertTitle>
        </Alert>
      </PlainDrawer>
    );
  if (source && (source.reason || !source.canCreate))
    return <Blocked source={source} />;
  return (
    <PurchaseCreateDrawer
      typeKey={type}
      listPath={type === 'deliveryNote' ? DELIVERY_PATH : INVOICE_PATH}
      icon={Undo2}
      tone='amber'
      eyebrow={t(`sales.returns.kind.${type}`)}
      title={t('sales.returns.newTitle')}
      description={description}
      initial={undefined}
      initialDraft={initialDraft}
      body={(_made, draft) => returnBody(source!, draft)}
      onScreen={onScreen}
    >
      {(form) => (
        <SalesReturnForm
          source={source!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          bar={form.bar}
          idPrefix='sales-return-new'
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
  if (!id || (type !== 'deliveryNote' && type !== 'salesInvoice'))
    return <PickSource />;
  return <NewReturn key={`${type}-${id}`} type={type} id={id} />;
}
