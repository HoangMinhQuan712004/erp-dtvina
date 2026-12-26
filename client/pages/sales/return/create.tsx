import { useTranslation } from '@nocobase/i18n/client';
import { Contact, Search as SearchIcon, Undo2 } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  CreateHead,
  PurchaseCreateDrawer,
} from '../../purchasing/create-drawer.js';
import { useSettled } from '../../purchasing/shared-hooks.js';
import { SalesReturnForm } from './form.js';
import { SalesReturnPicker } from './picker.js';
import {
  DELIVERY_PATH,
  draftOfSource,
  INVOICE_PATH,
  newReturnPath,
  onScreen,
  numberOf,
  recordPath,
  returnBody,
  type ReturnSource,
  type ReturnType,
} from './model.js';
import { NothingLeft } from '../../purchasing/return/nothing-left.js';

function PlainDrawer({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const shortEntry = useFeatureOff('fullEntry');
  const title = t(
    shortEntry ? 'salesShort.returnTitle' : 'sales.returns.newTitle',
  );
  return (
    <RouteDrawer title={title} bare className={DRAWER_WIDTH.invoice}>
      {/* The same head as every entry form: the subsystem's tile and a large title. */}
      <CreateHead icon={Undo2} title={title} />
      <div
        className='grid content-start gap-4 px-4 py-4 sm:px-6'
        data-slot='return-pick'
      >
        {children}
      </div>
    </RouteDrawer>
  );
}

interface SourceRow {
  readonly type: ReturnType;
  readonly id: string;
  readonly number: string | null;
  readonly customerName: string | null;
  readonly date: string | null;
  readonly notes: readonly string[];
  readonly items: readonly string[];
  readonly more: number;
}

interface SourcePage {
  readonly total: number;
  readonly rows: readonly SourceRow[];
}

const PAGE_SIZE = 30;

/** "Khách trả hàng": first the sale the goods come back from. */
function PickSource(): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [typed, setTyped] = useState('');
  const [customer, setCustomer] = useState('');
  const [pages, setPages] = useState(1);
  const search = useSettled(typed.trim());
  const invoices = useDocumentCan('salesInvoice', 'create').can;
  const query = new URLSearchParams({
    pageSize: String(PAGE_SIZE * pages),
    ...(search ? { search } : {}),
    ...(customer ? { customer } : {}),
  });
  const read = useListData<{ data: SourcePage }>(
    `sales/returns/sources?${query.toString()}`,
    { keepPreviousData: true },
  );
  const found = read.data?.data;
  const kept = new URLSearchParams(params);
  kept.delete('returnType');
  kept.delete('returnOf');
  return (
    <PlainDrawer>
      <div className='flex flex-col gap-2 sm:flex-row'>
        <InputGroup className='sm:flex-1'>
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setPages(1);
            }}
            placeholder={t('sales.returns.pick.search')}
            aria-label={t('sales.returns.pick.search')}
            className='pointer-coarse:min-h-11'
          />
        </InputGroup>
        <div className='w-full min-w-0 sm:w-64' data-slot='return-customer'>
          <CatalogPicker
            label={t('sales.returns.customer')}
            noun={t('sales.returns.customer')}
            source={`documents/${invoices ? 'salesInvoice' : 'deliveryNote'}/options/customer`}
            icon={Contact}
            tone='amber'
            value={customer || null}
            onChange={(next) => {
              setCustomer(next ?? '');
              setPages(1);
            }}
            clearable
            emptyText={t('sales.returns.pick.anyCustomer')}
          />
        </div>
      </div>
      {read.error ? (
        <Alert variant='destructive'>
          <AlertTitle>{t('sales.returns.pick.loadFailed')}</AlertTitle>
        </Alert>
      ) : !found ? (
        <Skeleton className='h-24 w-full' />
      ) : found.rows.length ? (
        <ul className='divide-y rounded-lg border' data-slot='return-sources'>
          {found.rows.map((row) => {
            const [pathname = '', made = ''] = newReturnPath(
              row.type,
              row.id,
            ).split('?');
            const to = new URLSearchParams(kept);
            for (const [name, value] of new URLSearchParams(made))
              to.set(name, value);
            return (
              <li key={row.id}>
                <Link
                  to={{ pathname, search: `?${to}` }}
                  className='grid min-h-11 gap-x-4 gap-y-1 px-3 py-2 text-13 hover:bg-muted sm:grid-cols-[11rem_minmax(0,1fr)_6rem_minmax(0,1.5fr)]'
                >
                  <span className='min-w-0'>
                    <span className='block font-semibold text-primary tabular-nums'>
                      {row.number}
                    </span>
                    <span className='block text-12 text-muted-foreground'>
                      {row.type === 'deliveryNote'
                        ? t('sales.returns.pick.unbilled')
                        : row.notes.length
                          ? t('sales.returns.pick.ofNotes', {
                              numbers: row.notes.join(', '),
                            })
                          : t('sales.returns.kind.salesInvoice')}
                    </span>
                  </span>
                  <span className='min-w-0 break-words'>
                    {row.customerName}
                  </span>
                  <span className='text-muted-foreground tabular-nums'>
                    {row.date ? dayText(row.date) : ''}
                  </span>
                  <span className='min-w-0 break-words'>
                    {row.items.join(', ')}
                    {row.more ? (
                      <span className='block text-12 text-muted-foreground'>
                        {t('sales.returns.pick.more', { count: row.more })}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className='text-13 text-muted-foreground'>
          {t(
            search || customer
              ? 'sales.returns.pick.noMatch'
              : 'sales.returns.pick.empty',
          )}
        </p>
      )}
      {found && found.total > found.rows.length ? (
        <Button variant='outline' onClick={() => setPages(pages + 1)}>
          {t('sales.returns.pick.showMore')}
        </Button>
      ) : null}
    </PlainDrawer>
  );
}

/** The first step: a table in a project of short forms, the list of the full edition otherwise. */
function PickStep(): ReactElement {
  const shortEntry = useFeatureOff('fullEntry');
  const invoices = useDocumentCan('salesInvoice', 'create').can;
  return shortEntry ? (
    <PlainDrawer>
      <SalesReturnPicker
        customerSource={`documents/${invoices ? 'salesInvoice' : 'deliveryNote'}/options/customer`}
      />
    </PlainDrawer>
  ) : (
    <PickSource />
  );
}

/** Nothing can be returned from the document: why, and where to go instead. */
function Blocked({ source }: { readonly source: ReturnSource }): ReactElement {
  const { t, i18n } = useTranslation();
  const number = (value: unknown): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      numberOf(value),
    );
  if (source.canCreate && source.reason === 'SALES_RETURN_QTY_EXCEEDS') {
    const note = source.type === 'deliveryNote';
    return (
      <PlainDrawer>
        <NothingLeft
          title={t(
            note
              ? 'shortForms.returnNothing.delivery'
              : 'shortForms.returnNothing.invoice',
            { number: source.number ?? '' },
          )}
          rows={source.lines.map((line) => ({
            key: line.sourceLineId,
            name: line.itemName ?? '',
            why: t(
              numberOf(line.delivered) > 0
                ? 'shortForms.returnNothing.allBack'
                : 'shortForms.returnNothing.notDelivered',
              { returned: number(line.returned) },
            ),
          }))}
          to={recordPath(source.type, source.id)}
          back={t(
            note
              ? 'shortForms.returnNothing.backDelivery'
              : 'shortForms.returnNothing.backInvoice',
          )}
        />
      </PlainDrawer>
    );
  }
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
  const navigate = useNavigate();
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
      shortTitle={t('salesShort.returnTitle')}
      description={description}
      initial={undefined}
      initialDraft={initialDraft}
      confirm={{ label: t('sales.returns.form.confirm'), inBar: true }}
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
          onReselect={() => void navigate({ search: '' })}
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
    return <PickStep />;
  return <NewReturn key={`${type}-${id}`} type={type} id={id} />;
}
