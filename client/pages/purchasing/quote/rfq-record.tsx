import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  FileDown,
  GitCompare,
  Mail,
  MessageSquareQuote,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import type { DocMetaItem } from '#components/document-form';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { saveStream } from '#components/excel/model';
import type { RecordPageContextValue } from '#components/record-page/context';
import { withoutRecordTab } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { formFields } from '../../catalogs/form-model.js';
import { textOf } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { TakeRequests } from '../request/take.js';
import { SendDialog } from './dialogs.js';
import {
  QUOTATION_PATH,
  QUOTE_SCOPES,
  RFQ_KEY,
  RFQ_PATH,
  rfqViewPath,
  type ActionState,
  type RfqSupplierRow,
  type RfqView,
} from './model.js';
import { useDocumentEdits, useMake } from './record-hooks.js';
import { BundleReport } from './record-shared.js';
import { RfqFields } from './rfq-fields.js';
import { QuotationChip, RfqChip } from './status.js';

const RUNNING = new Set(['approved', 'active', 'completed']);

/** "14/12 06:00", by the 24-hour clock in the person's own time zone. */
function momentOf(value: string): string {
  const at = new Date(value);
  const two = (part: number): string => String(part).padStart(2, '0');
  return `${two(at.getDate())}/${two(at.getMonth() + 1)} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** The suppliers of a confirmed request: the address, when the letter went, the answer, and what to do for each. */
function SupplierBoard({
  view,
  onPdf,
  onQuotation,
  working,
}: {
  readonly view: RfqView;
  readonly onPdf: (row: RfqSupplierRow) => void;
  readonly onQuotation: (row: RfqSupplierRow) => void;
  readonly working: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { pdf, addQuotation, send } = view.actions;
  const mailLock =
    send.reason === 'mailNotConfigured' || send.reason === 'mailSwitchedOff'
      ? send.reason
      : null;
  return (
    <section data-slot='purchase-rfq-board' className='grid min-w-0 gap-2'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
        <h3 className='text-sm font-semibold'>
          {t('purchasingQuotes.rfq.suppliers')}
        </h3>
        <span className='text-13 text-muted-foreground tabular-nums'>
          {t('purchasingQuotes.rfq.answered', view.received)}
        </span>
      </div>
      {mailLock ? (
        <p className='flex items-start gap-2 text-13 text-muted-foreground'>
          <TriangleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
          {t(`purchasingDocs.rfq.locks.${mailLock}`)}
        </p>
      ) : null}
      <ul className='divide-y rounded-lg border border-border'>
        {view.suppliers.map((row) => (
          <li
            key={row.rowId}
            data-supplier-row={row.rowId}
            className='flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-sm'
          >
            <div className='min-w-48 flex-1'>
              <p className='flex flex-wrap items-center gap-x-2'>
                <Link
                  to={`/purchasing/suppliers/${encodeURIComponent(row.supplier?.id ?? '')}`}
                  className='font-medium break-words text-primary underline-offset-4 hover:underline pointer-coarse:-my-2 pointer-coarse:inline-block pointer-coarse:py-3'
                >
                  {row.supplier?.name}
                </Link>
                {row.held ? (
                  <span className='text-12 text-tone-amber-foreground'>
                    {t('purchasingQuotes.rfq.held')}
                  </span>
                ) : null}
              </p>
              <p className='text-13 break-all text-muted-foreground'>
                {row.email ?? t('purchasingQuotes.rfq.noEmail')}
              </p>
              <p className='text-13 text-muted-foreground tabular-nums'>
                {row.emailSentAt
                  ? t('purchasingQuotes.rfq.sentAt', {
                      time: momentOf(row.emailSentAt),
                    })
                  : t('purchasingQuotes.rfq.notSent')}
              </p>
            </div>
            <div className='flex min-w-36 flex-col items-start gap-1'>
              {row.quotation ? (
                <>
                  <Link
                    to={`${QUOTATION_PATH}/${encodeURIComponent(row.quotation.id)}`}
                    className='font-medium text-primary tabular-nums underline-offset-4 hover:underline pointer-coarse:py-3'
                  >
                    {row.quotation.number}
                  </Link>
                  <QuotationChip stage={row.quotation.stage} />
                </>
              ) : (
                <span className='text-13 text-muted-foreground'>
                  {t('purchasingQuotes.rfq.notQuoted')}
                </span>
              )}
            </div>
            <div className='ml-auto flex flex-wrap gap-2'>
              {pdf.enabled ? (
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  className='pointer-coarse:h-11'
                  aria-label={t('purchasingQuotes.rfq.pdfOf', {
                    supplier: row.supplier?.name ?? '',
                  })}
                  onClick={() => onPdf(row)}
                >
                  <FileDown data-icon='inline-start' />
                  {t('purchasingQuotes.rfq.pdf')}
                </Button>
              ) : null}
              {addQuotation.enabled ? (
                <Button
                  type='button'
                  size='sm'
                  variant={row.quotation ? 'ghost' : 'outline'}
                  className='pointer-coarse:h-11'
                  disabled={working}
                  onClick={() => onQuotation(row)}
                >
                  <Plus data-icon='inline-start' />
                  {t('purchasingQuotes.rfq.addQuotation')}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RfqRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const noStock = useFeatureOff('stock');
  const warehouses = useCatalogRows('warehouse');
  const listTo = `${RFQ_PATH}${withoutRecordTab(search)}`;
  const held = useDocumentEdits(RFQ_KEY, id);
  const { description, bundle } = held;
  const { working, make } = useMake();
  const [sending, setSending] = useState(false);
  const read = useListData<{ data: RfqView }>(rfqViewPath(id), {
    scopes: QUOTE_SCOPES,
  });
  const view = read.data?.data;
  const stored = textOf(bundle?.record.updatedAt);
  const reload = read.reload;
  // A save or a step of the record changes the buttons and the suppliers.
  useEffect(() => {
    if (stored) reload();
  }, [stored, reload]);

  const pdf = async (row: RfqSupplierRow): Promise<void> => {
    try {
      await saveStream(
        await api.stream({
          path: `${rfqViewPath(id)}/suppliers/${encodeURIComponent(row.rowId)}/pdf`,
        }),
        `${view?.number ?? 'rfq'} ${row.supplier?.name ?? ''}.pdf`,
      );
    } catch {
      toaster.show({
        type: 'error',
        title: t('purchasingQuotes.rfq.pdfFailed'),
      });
    }
  };
  const quotation = (row: RfqSupplierRow): void =>
    void make(
      `${rfqViewPath(id)}/createQuotation`,
      { supplier: row.supplier?.id ?? '' },
      QUOTATION_PATH,
      'supplierQuotation',
    );

  const info = (page: RecordPageContextValue): ReactElement => {
    held.seePage(page);
    if (!description) return <Skeleton className='h-40 w-full' />;
    const record = page.bundle.record;
    const status = textOf(record.status);
    const { draft, edit, bar } = held.draftFor(page);
    const editable =
      page.editable && (status === 'draft' || status === 'returned');
    const facts: DocMetaItem[] = [
      {
        key: 'asked',
        label: t('purchasingDocs.rfq.fields.transactionDate'),
        value: dayText(textOf(record.transactionDate)),
      },
      ...(record.scheduleDate
        ? [
            {
              key: 'needed',
              label: t('purchasingDocs.rfq.fields.scheduleDate'),
              value: dayText(textOf(record.scheduleDate)),
            },
          ]
        : []),
      ...(!noStock && record.deliveryWarehouse
        ? [
            {
              key: 'warehouse',
              label: t('purchasingDocs.rfq.fields.deliveryWarehouse'),
              value: warehouses.name(record.deliveryWarehouse),
            },
          ]
        : []),
    ];
    return (
      <div data-slot='purchase-rfq-info-tab'>
        <RfqFields
          description={description}
          draft={draft}
          onChange={editable ? edit : undefined}
          addExtra={
            editable ? (
              <TakeRequests draft={draft} onChange={edit} />
            ) : undefined
          }
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          idPrefix='purchase-rfq'
          status={status}
          facts={facts}
          board={
            !editable && status !== 'draft' && view ? (
              <SupplierBoard
                view={view}
                working={working}
                onPdf={(row) => void pdf(row)}
                onQuotation={quotation}
              />
            ) : null
          }
          bar={bar(editable)}
        />
      </div>
    );
  };

  const sendButton = (send: ActionState, primary: boolean) =>
    send.reason === 'noPermission' ? null : (
      <Button
        type='button'
        size='sm'
        variant={primary ? 'default' : 'outline'}
        className='pointer-coarse:h-11 sm:max-lg:[&>svg]:hidden'
        disabled={!send.enabled}
        title={
          send.reason ? t(`purchasingDocs.rfq.locks.${send.reason}`) : undefined
        }
        onClick={() => setSending(true)}
      >
        <Mail data-icon='inline-start' />
        {t('purchasingQuotes.rfq.send')}
      </Button>
    );

  return (
    <>
      <DocumentRecordDrawer
        type={RFQ_KEY}
        recordId={id}
        width={DRAWER_WIDTH.invoice}
        propertyColumn
        saveInHeader={false}
        icon={MessageSquareQuote}
        tone='blue'
        list={{ label: t('purchasingQuotes.rfq.title'), to: listTo }}
        recordHref={(other) =>
          `${RFQ_PATH}/${encodeURIComponent(other)}${search}`
        }
        title={(current) => textOf(current.record.number)}
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={held.setBundle} />
            {view ? <RfqChip stage={view.stage} /> : null}
          </>
        )}
        singleStatus={() => true}
        blocks={[
          'quickActions',
          'approval',
          'assignments',
          'owner',
          'attachments',
        ]}
        comments
        createItems={() => []}
        fieldLabel={(name) => {
          const field = description
            ? formFields(description).find((item) => item.name === name)
            : undefined;
          return field && !field.common
            ? t(field.title)
            : t(`documents.columns.${name}`, { defaultValue: name });
        }}
        tabs={[
          {
            value: 'info',
            label: t('purchasingScreens.lines'),
            count: (bundle?.record.lines as { items?: unknown[] } | undefined)
              ?.items?.length,
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            content: info,
          },
        ]}
        stateActions={(page) => {
          if (!view || !RUNNING.has(textOf(page.bundle.record.status)))
            return null;
          const { send, compare } = view.actions;
          const unsent = view.suppliers.some(
            (row) => row.sendEmail && !row.emailSentAt,
          );
          return (
            <>
              {sendButton(send, !compare.enabled && unsent)}
              {compare.enabled ? (
                <Button
                  type='button'
                  size='sm'
                  className='pointer-coarse:h-11 sm:max-lg:[&>svg]:hidden'
                  onClick={() =>
                    void navigate(
                      `${RFQ_PATH}/${encodeURIComponent(id)}/comparison`,
                    )
                  }
                >
                  <GitCompare data-icon='inline-start' />
                  {t('purchasingQuotes.rfq.compare')}
                </Button>
              ) : null}
            </>
          );
        }}
        {...held.page}
        stateActionsLast
        fillActionsOnPhone
        frame='document'
        watch={QUOTE_SCOPES}
      />
      {sending && view ? (
        <SendDialog
          recordId={id}
          subject={view.subject}
          message={textOf(bundle?.record.messageToSupplier)}
          rows={view.suppliers}
          onClose={() => setSending(false)}
          onDone={() => {
            setSending(false);
            reload();
          }}
        />
      ) : null}
    </>
  );
}

/** A request for quotation's drawer over its list. */
export function RfqRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <RfqRecord key={id} id={id} />;
}
