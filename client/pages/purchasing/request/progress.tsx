import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocLines,
  DocumentFrame,
  DocView,
  type DocDetail,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { ENTRY_PATH } from '../../stock/voucher-config.js';
import { ORDER_PATH } from '../config.js';
import { Progress } from '../shared.js';
import { CARD_NAME } from './fields.js';
import {
  REQUEST_KEY,
  requestViewPath,
  type RequestView,
  type ViewLine,
} from './model.js';

const EPSILON = 1e-9;

type Row = ViewLine & { readonly id: string };

/**
 * A request that left draft: what each line needs, what was taken of it and what is left, and, to buy, the supplier the
 * rest is ordered from. All figures are the server's (`request-view.ts`).
 */
export function RequestProgress({
  view,
  description,
  facts,
  note,
  canSupply,
}: {
  readonly view: RequestView;
  readonly description: DocumentTypeDescription;
  readonly facts: readonly DocMetaItem[];
  readonly note?: ReactNode;
  /** May choose the supplier of the lines (create on the purchase order). */
  readonly canSupply: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const noStock = useFeatureOff('stock');
  const [saving, setSaving] = useState(false);
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language);
  const buying = view.purpose === 'purchase';
  const open = view.status === 'approved' || view.status === 'active';
  const supplierField = description.lines
    .find((line) => line.key === 'items')
    ?.fields.find((field) => field.name === 'supplier');
  const refs = useMemo(
    (): CatalogRefs => ({
      supplier: Object.fromEntries(
        view.lines.flatMap((line) =>
          line.supplier
            ? [
                [
                  line.supplier.id,
                  { code: '', name: line.supplier.name, active: true },
                ],
              ]
            : [],
        ),
      ),
    }),
    [view.lines],
  );

  const supply = async (lineId: string, supplier: string): Promise<void> => {
    if (saving) return;
    setSaving(true);
    const path = `${requestViewPath(view.id)}/suppliers`;
    const json = { lines: [{ lineId, supplier: supplier || null }] };
    try {
      await submission.run({ path, body: json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({ scopes: [`documents/${REQUEST_KEY}`] });
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string }).reason ?? '';
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: t('purchasingScreens.request.saveFailed'),
        }),
      });
    } finally {
      setSaving(false);
    }
  };

  const nameOf = (row: ViewLine): string => row.item.name || row.itemName || '';
  const unit = (row: ViewLine): string => row.uom?.name ?? '';

  const supplierCell = (row: ViewLine): ReactNode => {
    if (!(row.remainingQty > EPSILON)) return null;
    if (!canSupply || !open || !supplierField)
      return <span className='break-words'>{row.supplier?.name ?? ''}</span>;
    return (
      <DocControl
        docType={REQUEST_KEY}
        field={supplierField}
        line='items'
        id={fieldId('request-supplier', row.id)}
        label={t('purchasingScreens.request.supplier')}
        value={row.supplier?.id ?? ''}
        onChange={(next) => void supply(row.id, next)}
        head={{}}
        refs={refs}
        clearable={false}
        // Chosen, it reads as text and shows the name whole; empty, it keeps the frame that says "choose".
        bare={Boolean(row.supplier)}
        placeholder={t('purchasingScreens.request.chooseSupplier')}
        className='w-full min-w-0 text-left'
      />
    );
  };

  const links = (row: ViewLine): ReactNode =>
    row.documents.map((made) => (
      <Link
        key={`${made.type}:${made.id}`}
        to={`${made.type === 'stockEntry' ? ENTRY_PATH : ORDER_PATH}/${encodeURIComponent(made.id)}`}
        className='text-12 whitespace-nowrap text-primary underline-offset-4 hover:underline pointer-coarse:py-3.5'
      >
        {made.number ?? ''}
        {made.status === 'draft' ? ` (${t('docs.statuses.draft')})` : ''}
      </Link>
    ));

  // The figure columns hold a figure and nothing else (rule 22b): what a line is waiting for (done, drafted, the documents made, the
  // reorder level) stands in the "Tình trạng" column.
  const taken = (row: ViewLine): ReactNode =>
    row.orderedQty > 0 ? (
      <span className='tabular-nums'>{figure(row.orderedQty)}</span>
    ) : (
      <span className='text-muted-foreground'>—</span>
    );

  const left = (row: ViewLine, withUnit = true): ReactNode =>
    row.remainingQty > EPSILON ? (
      <span className='font-semibold text-tone-amber-foreground tabular-nums'>
        {withUnit
          ? figure(row.remainingQty)
          : t('purchasingScreens.request.shortLeft', {
              qty: `${figure(row.remainingQty)} ${unit(row)}`,
            })}
      </span>
    ) : withUnit ? (
      <span className='text-muted-foreground'>—</span>
    ) : row.draftQty > EPSILON ? (
      <span className='text-muted-foreground'>
        {t('purchasingScreens.request.drafted')}
      </span>
    ) : (
      <span className='font-medium text-tone-green-foreground'>
        {t('purchasingScreens.request.full')}
      </span>
    );

  const stateCell = (row: ViewLine): ReactNode => (
    <span className='flex min-w-0 flex-col px-1 leading-tight'>
      {row.remainingQty > EPSILON ? null : row.draftQty > EPSILON ? (
        <span className='text-muted-foreground'>
          {t('purchasingScreens.request.drafted')}
        </span>
      ) : (
        <span className='font-medium text-tone-green-foreground'>
          {t('purchasingScreens.request.full')}
        </span>
      )}
      {links(row)}
      {row.reorderLevel ? (
        <span className='text-12 text-muted-foreground'>
          {t('purchasingScreens.request.level', {
            qty: figure(row.reorderLevel),
          })}
        </span>
      ) : null}
    </span>
  );

  const onHandCell = (row: ViewLine): ReactNode =>
    row.onHandQty === null ? null : (
      <span className='tabular-nums'>{figure(row.onHandQty)}</span>
    );

  const hasOnHand =
    !noStock && view.lines.some((row) => row.onHandQty !== null);
  const supplying =
    buying && view.lines.some((row) => row.remainingQty > EPSILON);

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      width: 'minmax(10.5rem,1fr)',
      keepFloor: true,
    },
    ...(hasOnHand
      ? [
          {
            key: 'onHand',
            header: t('purchasingScreens.request.onHand'),
            role: 'quantity' as const,
            width: '4.5rem',
            wrapHeader: true,
          },
        ]
      : []),
    {
      key: 'qty',
      header: t('purchasingScreens.request.need'),
      role: 'quantity',
      width: '4rem',
    },
    {
      key: 'uom',
      header: t('purchasingScreens.unitColumn'),
      role: 'text',
      width: 'minmax(3.5rem,7rem)',
    },
    {
      key: 'taken',
      header: t(`purchasingScreens.request.taken.${view.purpose}`),
      role: 'quantity',
      width: '4.25rem',
      wrapHeader: true,
    },
    {
      key: 'left',
      header: t(`purchasingScreens.request.left.${view.purpose}`),
      role: 'quantity',
      width: '4.75rem',
      wrapHeader: true,
    },
    {
      key: 'state',
      header: t('purchasingScreens.request.state'),
      role: 'text',
      width: 'minmax(9rem,10rem)',
    },
    ...(supplying
      ? [
          {
            key: 'supplier',
            header: t('purchasingScreens.request.supplier'),
            role: 'text' as const,
            width: '11.25rem',
          },
        ]
      : []),
    ...(view.purpose === 'transfer'
      ? [
          {
            key: 'from',
            header: t('purchasingScreens.request.from'),
            role: 'text' as const,
            width: '6rem',
          },
        ]
      : []),
  ];

  const renderCell = (row: Row, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return <span className='break-words'>{nameOf(row)}</span>;
      case 'onHand':
        return onHandCell(row);
      case 'qty':
        return (
          <span className='tabular-nums'>{figure(row.qty)}</span>
        );
      // The unit has its own column (owner 2026-12-19, record-layout rule 22b).
      case 'uom':
        return <span>{unit(row)}</span>;
      case 'taken':
        return taken(row);
      case 'left':
        return left(row);
      case 'state':
        return stateCell(row);
      case 'supplier':
        return supplierCell(row);
      case 'from':
        return (
          <span className='break-words pr-1'>{row.fromWarehouse?.name ?? ''}</span>
        );
      default:
        return null;
    }
  };

  const card = (row: ViewLine): ReactNode => (
    <div className='grid gap-1.5 text-13 text-muted-foreground tabular-nums'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
        <span>
          {t(`purchasingScreens.request.card.${view.purpose}`, {
            need: `${figure(row.qty)} ${unit(row)}`,
            taken: figure(row.orderedQty),
          })}
        </span>
        {left(row, false)}
      </div>
      {row.onHandQty !== null && !noStock ? (
        <span>
          {row.reorderLevel
            ? t('purchasingScreens.request.card.stockLevel', {
                qty: figure(row.onHandQty),
                level: figure(row.reorderLevel),
              })
            : t('purchasingScreens.request.card.stock', {
                qty: figure(row.onHandQty),
              })}
        </span>
      ) : null}
      {row.documents.length ? (
        <span className='flex flex-wrap gap-x-3'>{links(row)}</span>
      ) : null}
      {supplying ? supplierCell(row) : null}
    </div>
  );

  const details = (row: ViewLine): DocDetail[] => {
    const found: DocDetail[] = [];
    const info = (key: string, label: string, value: string): void => {
      if (value) found.push({ key, label, kind: 'info', value });
    };
    info(
      'description',
      t('purchasingScreens.details.description'),
      row.description !== nameOf(row) ? (row.description ?? '') : '',
    );
    // A line says its day and warehouse only where they are not the request's.
    if (row.scheduleDate !== view.scheduleDate)
      info(
        'needed',
        t('purchasingDocs.requestItem.fields.scheduleDate'),
        dayText(row.scheduleDate ?? ''),
      );
    if (!noStock && row.warehouse?.id !== view.setWarehouse?.id)
      info(
        'warehouse',
        t('purchasingDocs.requestItem.fields.warehouse'),
        row.warehouse?.name ?? '',
      );
    if (view.anyReceived && row.receivedQty > 0)
      info(
        'received',
        t('purchasingDocs.requestItem.fields.receivedQty'),
        `${figure(row.receivedQty)} ${unit(row)}`,
      );
    return found;
  };

  const bar = (
    key: string,
    value: number,
    label: string,
    text: string,
  ): ReactElement => (
    <div className='grid gap-1' data-slot={`progress-${key}`}>
      <FigureRow name={key} label={label} value={text} />
      <Progress value={value} label={label} />
    </div>
  );

  return (
    <DocumentFrame
      summary={[
        t(`purchasingDocs.options.purpose.${view.purpose}`),
        view.scheduleDate ? dayText(view.scheduleDate) : '',
      ].filter(Boolean)}
      strip={null}
      top={
        <div data-slot='purchase-request-fields' className='min-w-0'>
          <DocView facts meta={facts} />
        </div>
      }
      lines={
        <>
          {note}
          <div data-slot='purchase-request-lines' className='min-w-0'>
            <DocLines<Row>
              mode='view'
              rows={view.lines}
              columns={columns}
              renderCell={(row, column, _index, layout) =>
                layout === 'card' && column.key === 'item' ? (
                  <div className={CARD_NAME}>{nameOf(row)}</div>
                ) : (
                  <div
                    className={cn(
                      column.key === 'item' || column.key === 'supplier'
                        ? 'min-w-0'
                        : column.key === 'from'
                          ? 'min-w-0'
                          : 'flex min-h-8 w-full items-center justify-end',
                      column.key === 'item' && 'pt-1.5',
                    )}
                  >
                    {renderCell(row, column)}
                  </div>
                )
              }
              cardBody={card}
              renderDetails={details}
              cellDeps={[t, i18n.language, view, canSupply, refs, saving]}
              rowLabel={(_row, index) =>
                t('purchasingScreens.rowLabel', { number: index + 1 })
              }
              rowTitle={nameOf}
            />
          </div>
        </>
      }
      totals={
        view.status === 'cancelled' || view.status === 'draft' ? null : (
          <PropertyGroup title={t('purchasingScreens.request.progress.title')}>
            {bar(
              'lines',
              view.progressOrdered,
              t(`purchasingScreens.request.progress.lines.${view.purpose}`),
              t('purchasingScreens.request.progress.of', view.orderedLines),
            )}
            {view.purpose === 'purchase' ||
            (view.purpose === 'transfer' && view.viaTransit)
              ? bar(
                  'received',
                  view.progressReceived,
                  t(
                    view.purpose === 'transfer'
                      ? 'purchasingScreens.request.progress.arrived'
                      : 'purchasingScreens.request.progress.received',
                  ),
                  view.anyReceived
                    ? `${Math.min(view.progressReceived < 100 ? 99 : 100, Math.round(view.progressReceived))}%`
                    : t('purchasingScreens.request.progress.none'),
                )
              : null}
          </PropertyGroup>
        )
      }
      totalsWide
      placement='page'
      after={
        view.remarks ? (
          <PropertyGroup title={t('purchasingScreens.request.other')}>
            <ReadRow label={t('purchasingDocs.request.fields.remarks')} long>
              {view.remarks}
            </ReadRow>
          </PropertyGroup>
        ) : null
      }
    />
  );
}
