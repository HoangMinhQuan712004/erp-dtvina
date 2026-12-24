import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ClipboardList } from 'lucide-react';
import type { ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import {
  bundlePath,
  type RecordPageBundle,
} from '#components/record-page/model';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { fieldId } from '../../catalogs/noun.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { orderOfSource } from '../paper/model.js';
import { OrderPicker } from '../paper/pickers.js';
import { WORK_ORDER_KEY } from '../work-order/model.js';
import { JOB_CARD_KEY, JOB_CARD_PATH } from './model.js';
import '../short/short.css';

type Row = Readonly<Record<string, unknown>>;

/**
 * "Thêm phiếu công đoạn" (dot 4, "Nối sau commit" 6; ERPNext `make_job_card`, mapper.py:472): a card the person adds by hand for one
 * operation row of a work order, for the quantity they give (empty: what the operation still lacks cards for, which the server works
 * out), as when one operation is split between two workers or two shifts. The page is opened from the order's "Tạo ▾"
 * (`?source=workOrder:<id>`); the card joins the order's chain (`sources`) and is written as a draft.
 */
export function JobCardCreatePage(): ReactElement {
  // Another order has other operations: the form starts again.
  const [params] = useSearchParams();
  return <JobCardCreate key={params.get('source') ?? ''} />;
}

function JobCardCreate(): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const orderId = orderOfSource(params.get('source'));
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${JOB_CARD_KEY}`,
  );
  const description = useVisibleDescription(JOB_CARD_KEY, described.data?.data);
  const order = useListData<{ data: RecordPageBundle }>(
    bundlePath(WORK_ORDER_KEY, orderId),
    { active: orderId !== '' },
  );
  const bundle = order.data?.data;
  const short = useFeatureOff('fullEntry');
  const uoms = useCatalogRows('uom');
  const stations = useCatalogRows('workstation');
  const cards = useListData<{ data: { items: readonly Row[] } }>(
    `documents/${JOB_CARD_KEY}/records?limit=100&count=false&filter=${encodeURIComponent(
      JSON.stringify([{ field: 'workOrderId', op: 'eq', value: orderId }]),
    )}`,
    { active: short && orderId !== '' },
  ).data?.data.items;
  /** What an operation still lacks cards for. */
  const lacking = (row: Row): number =>
    Math.max(
      0,
      Math.round(
        (numberOf(textOf(bundle?.record.qty)) -
          (cards ?? [])
            .filter(
              (card) =>
                card.workOrderOperationId === row.id &&
                card.status !== 'cancelled',
            )
            .reduce(
              (sum, card) =>
                sum +
                numberOf(textOf(card.forQuantity)) -
                (card.status === 'approved'
                  ? numberOf(textOf(card.pendingQty))
                  : 0),
              0,
            )) *
          1000,
      ) / 1000,
    );
  const unit = uoms.name(textOf(bundle?.record.uomId));
  const operations =
    (bundle?.record.lines as Record<string, readonly Row[]> | undefined)
      ?.operations ?? [];
  const nameOf = (row: Row): string => {
    const name = textOf(
      bundle?.refs?.catalogs?.operation?.[textOf(row.operationId)]?.name,
    );
    const sequence = textOf(row.sequence);
    return [sequence, name || textOf(row.operationId)]
      .filter((part) => part !== '')
      .join('. ');
  };
  const text = (key: string): string =>
    t(`manufacturingScreens.jobCard.create.${key}`);
  return (
    <PurchaseCreateDrawer
      typeKey={JOB_CARD_KEY}
      listPath={JOB_CARD_PATH}
      icon={ClipboardList}
      tone='amber'
      eyebrow={t('manufacturingScreens.jobCard.title')}
      title={text('title')}
      description={description}
      initial={orderId ? { workOrderId: orderId } : undefined}
      body={(made) => ({
        ...made,
        ...(orderId
          ? { sources: [{ type: WORK_ORDER_KEY, id: orderId }] }
          : {}),
      })}
    >
      {(form) => {
        const values = form.draft.values;
        const set = (patch: Record<string, string>): void =>
          form.onChange({ ...form.draft, values: { ...values, ...patch } });
        const rowId = textOf(values.workOrderOperationId);
        const errors: DocError[] = Object.entries(form.problems).map(
          ([path, message]) => ({ field: path, label: `${path}: ${message}` }),
        );
        const choices = short ? (
          <div
            data-slot='job-card-create'
            className='mx-auto grid w-full max-w-[36rem] content-start gap-4 px-4 py-5'
          >
            <DocField
              name='workOrderId'
              label={t('manufacturingShort.paper.order')}
              required
            >
              <OrderPicker
                orderId={orderId}
                onPick={(next) =>
                  void navigate(
                    `${JOB_CARD_PATH}/new?source=workOrder:${encodeURIComponent(next)}`,
                    { replace: true },
                  )
                }
              />
            </DocField>
            {orderId ? (
              <DocField
                name='workOrderOperationId'
                label={text('operation')}
                required
                error={form.problems.workOrderOperationId}
              >
                <div
                  role='radiogroup'
                  aria-label={text('operation')}
                  className='grid gap-2'
                >
                  {operations.map((row) => {
                    const left = lacking(row);
                    const on = rowId === textOf(row.id);
                    return (
                      <button
                        key={textOf(row.id)}
                        type='button'
                        role='radio'
                        aria-checked={on}
                        disabled={left <= 0}
                        onClick={() =>
                          set({
                            workOrderOperationId: textOf(row.id),
                            forQuantity: String(left),
                          })
                        }
                        className={cn(
                          'flex min-h-14 items-center justify-between gap-3 rounded-lg border bg-background px-3.5 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                          on &&
                            'border-primary bg-primary/5 ring-1 ring-primary',
                          left <= 0 && 'bg-muted/50 text-muted-foreground',
                        )}
                      >
                        <span className='grid min-w-0'>
                          <b className='truncate text-sm'>{nameOf(row)}</b>
                          <span className='truncate text-13 text-muted-foreground'>
                            {stations.name(textOf(row.workstationId))}
                          </span>
                        </span>
                        <b className='shrink-0 text-sm tabular-nums'>
                          {left <= 0
                            ? t('manufacturingShort.view.cardsFull')
                            : t('manufacturingShort.view.rest', {
                                qty: `${formatAmount(String(left), i18n.language)} ${unit}`,
                              })}
                        </b>
                      </button>
                    );
                  })}
                </div>
              </DocField>
            ) : null}
            {rowId ? (
              <DocField
                name='forQuantity'
                label={text('quantity')}
                required
                error={form.problems.forQuantity}
                htmlFor={fieldId('job-card-new', 'quantity')}
              >
                <NumberCell
                  id={fieldId('job-card-new', 'quantity')}
                  value={textOf(values.forQuantity)}
                  onChange={(next) => set({ forQuantity: next })}
                  unit='number'
                  label={text('quantity')}
                  invalid={Boolean(form.problems.forQuantity)}
                  className='w-full min-w-0 text-lg pointer-coarse:h-12'
                />
              </DocField>
            ) : null}
          </div>
        ) : null;
        return (
          <DocumentFrame
            strip={<DocErrorStrip errors={errors} />}
            top={
              choices ?? (
                <div data-slot='job-card-create' className={BAND_FRAME}>
                  <div
                    className={`${BAND_ROW} @max-[48rem]/band:grid @max-[48rem]/band:grid-cols-2 @max-[30rem]/band:grid-cols-1`}
                  >
                    <DocField
                      name='workOrderId'
                      label={t('manufacturingShort.paper.order')}
                      required
                    >
                      <OrderPicker
                        orderId={orderId}
                        onPick={(next) =>
                          void navigate(
                            `${JOB_CARD_PATH}/new?source=workOrder:${encodeURIComponent(next)}`,
                            { replace: true },
                          )
                        }
                      />
                    </DocField>
                    <DocField
                      name='workOrderOperationId'
                      label={text('operation')}
                      required
                      error={form.problems.workOrderOperationId}
                      htmlFor={fieldId('job-card-new', 'operation')}
                    >
                      <Select
                        items={operations.map((row) => ({
                          value: textOf(row.id),
                          label: nameOf(row),
                        }))}
                        value={rowId || null}
                        onValueChange={(next) =>
                          next && set({ workOrderOperationId: String(next) })
                        }
                      >
                        <SelectTrigger
                          id={fieldId('job-card-new', 'operation')}
                          className='w-full min-w-0 pointer-coarse:h-11'
                          aria-label={text('operation')}
                        >
                          <SelectValue placeholder={text('pickOperation')} />
                        </SelectTrigger>
                        <SelectContent>
                          {operations.map((row) => (
                            <SelectItem
                              key={textOf(row.id)}
                              value={textOf(row.id)}
                            >
                              {nameOf(row)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </DocField>
                    <DocField
                      name='forQuantity'
                      label={text('quantity')}
                      error={form.problems.forQuantity}
                      htmlFor={fieldId('job-card-new', 'quantity')}
                    >
                      <NumberCell
                        id={fieldId('job-card-new', 'quantity')}
                        value={textOf(values.forQuantity)}
                        onChange={(next) => set({ forQuantity: next })}
                        unit='number'
                        label={text('quantity')}
                        invalid={Boolean(form.problems.forQuantity)}
                        className='w-full min-w-0 pointer-coarse:h-11'
                      />
                      <span className='text-13 text-muted-foreground'>
                        {text('quantityHint')}
                      </span>
                    </DocField>
                  </div>
                </div>
              )
            }
            placement='page'
            bar={
              <DocBar
                edited={form.bar.edited}
                errors={errors.length}
                onNextError={() => {
                  const first = errors[0];
                  if (first) focusDocField(first.field);
                }}
                onDiscard={form.bar.onDiscard}
                busy={form.bar.busy}
                summary={short ? undefined : text('draftNote')}
                primary={{
                  label: short
                    ? t('manufacturingShort.view.addCard')
                    : t('manufacturingScreens.paper.saveDraft'),
                  shortcut: 'Ctrl S',
                  onSelect: form.bar.onSave,
                }}
              />
            }
          />
        );
      }}
    </PurchaseCreateDrawer>
  );
}
