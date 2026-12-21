import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Calculator, RefreshCw } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import {
  DocDialog,
  DocLines,
  type DocLineColumn,
} from '#components/document-form';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import { withoutRecordTab } from '#components/record-page/model';
import type { DocumentTypeDescription } from '#components/document-list';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { RecordRefLink } from '#components/record-ref-link';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { useAccountingFramework } from '#hooks/use-accounting-framework';
import { dayText } from '#lib/day-text';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { useNoMoney } from '../price-group.js';
import { PaperChip } from '../paper/status.js';
import { WORK_ORDER_PATH } from '../work-order/model.js';
import { FORM_CODES, useCostBooks } from './books-model.js';
import { CardsTab, LedgerTab } from './books-tabs.js';
import { COSTING_KEY, COSTING_PATH, type CostingLine } from './model.js';

type Row = CostingLine & { readonly id: string };

const sum = (rows: readonly Row[], key: keyof CostingLine): number =>
  rows.reduce((all, row) => all + numberOf(row[key]), 0);

/** Theo lệnh: the four figures of the period, the line of each work order, and the work in progress a person writes (mock gia-thanh-da-chay). */
function OrdersTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const uoms = useCatalogRows('uom');
  // A unit's name comes from the record's own references first: the catalog read above holds only its first 200 units of 241.
  const uomName = (id: string): string =>
    textOf(page.bundle.refs?.catalogs?.uom?.[id]?.name) || uoms.name(id);
  const framework = useAccountingFramework() ?? 'tt99';
  const record = page.bundle.record;
  const id = textOf(record.id);
  const draft = ['draft', 'review', 'returned'].includes(textOf(record.status));
  const editable = page.editable && draft;
  const lines = useMemo(
    () =>
      (
        (record.lines as Record<string, readonly CostingLine[]> | undefined)
          ?.lines ?? []
      ).map((line) => ({ ...line, id: textOf(line.id) || line.workOrderId })),
    [record.lines],
  );
  // The line carries the number of its order and the product's name (the documents list cannot be asked for a set of ids).
  const orderOf = (orderId: string) => {
    const line = lines.find((row) => row.workOrderId === orderId);
    return line
      ? {
          number: textOf(line.workOrderNumber),
          itemName: textOf(line.itemName),
        }
      : undefined;
  };
  const [editing, setEditing] = useState<Row>();
  const [qty, setQty] = useState('');
  const [percents, setPercents] = useState({
    material: '',
    labor: '',
    overhead: '',
  });
  const [busy, setBusy] = useState(false);
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.costing.${key}`, options);
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language);
  const noMoney = !page.bundle.record || record.totalIncurred === undefined;
  const books = useCostBooks(page, !noMoney && lines.length > 0);

  const request = async (
    method: 'PATCH' | 'POST',
    path: string,
    json?: unknown,
  ): Promise<void> => {
    try {
      await api.request({ path, method, ...(json ? { json } : {}) });
    } catch (error) {
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, {
          ...found?.metadata,
          defaultValue: text('failed'),
        }),
      });
      throw error;
    }
  };
  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      await request(
        'POST',
        `manufacturing/costings/${encodeURIComponent(id)}/run`,
      );
      announceDataChange({ scopes: [`documents/${COSTING_KEY}`] });
      page.reload();
    } catch {
      // shown above
    } finally {
      setBusy(false);
    }
  };
  const saveEnding = async (): Promise<void> => {
    if (!editing) return;
    setBusy(true);
    try {
      // The run keeps the ending work in progress of each order and works everything else out again.
      await request(
        'PATCH',
        `documents/${COSTING_KEY}/records/${encodeURIComponent(id)}`,
        {
          lines: {
            lines: lines.map((line) => ({
              values: {
                workOrderId: line.workOrderId,
                endingWipQty:
                  line.id === editing.id
                    ? numberOf(qty)
                    : numberOf(line.endingWipQty),
                endingWipMaterialPercent:
                  line.id === editing.id
                    ? numberOf(percents.material)
                    : numberOf(line.endingWipMaterialPercent),
                endingWipLaborPercent:
                  line.id === editing.id
                    ? numberOf(percents.labor)
                    : numberOf(line.endingWipLaborPercent),
                endingWipOverheadPercent:
                  line.id === editing.id
                    ? numberOf(percents.overhead)
                    : numberOf(line.endingWipOverheadPercent),
              },
            })),
          },
        },
      );
      await request(
        'POST',
        `manufacturing/costings/${encodeURIComponent(id)}/run`,
      );
      announceDataChange({ scopes: [`documents/${COSTING_KEY}`] });
      setEditing(undefined);
      page.reload();
    } catch {
      // shown above
    } finally {
      setBusy(false);
    }
  };

  const columns: DocLineColumn[] = [
    {
      key: 'order',
      header: text('columns.order'),
      role: 'name',
      width: 'minmax(18rem,1fr)',
      keepFloor: true,
      defaultPinned: true,
    },
    ...(noMoney
      ? []
      : (
          [
            ['opening', 'opening'],
            ['material', 'material'],
            ['labor', 'labor'],
            ['overhead', 'overhead'],
          ] as const
        ).map(([key, title]): DocLineColumn => ({
          key,
          header: text(`columns.${title}`),
          role: 'amount',
          width: 'minmax(5.5rem,8rem)',
          card: 'pair',
          wrapHeader: true,
        }))),
    ...(noMoney
      ? []
      : (
          [
            ['ending', 'endingValue'],
            ['total', 'total'],
          ] as const
        ).map(([key, title]): DocLineColumn => ({
          key,
          header: text(`columns.${title}`),
          role: 'amount',
          width: 'minmax(6rem,9rem)',
          card: 'pair',
          wrapHeader: true,
        }))),
    {
      key: 'made',
      header: text('columns.made'),
      role: 'quantity',
      width: '4.5rem',
      card: 'pair',
      wrapHeader: true,
    },
    {
      key: 'uom',
      header: text('columns.uom'),
      role: 'text',
      width: 'minmax(4.25rem,5rem)',
      card: 'pair',
    },
    ...(noMoney
      ? []
      : [
          {
            key: 'variance',
            header: text('columns.variance'),
            role: 'amount' as const,
            width: 'minmax(6.5rem,9rem)',
            card: 'pair' as const,
            wrapHeader: true,
          },
        ]),
  ];
  const cell = (row: Row, column: DocLineColumn): ReactElement | null => {
    const number = (value: string, node: string): ReactElement => (
      <span className='tabular-nums' data-cell={value}>
        {node}
      </span>
    );
    switch (column.key) {
      case 'order': {
        const order = orderOf(row.workOrderId);
        const unitName = uomName(textOf(row.uomId));
        const percent = figure(
          Math.round(
            ((numberOf(row.endingWipMaterialPercent) +
              numberOf(row.endingWipLaborPercent) +
              numberOf(row.endingWipOverheadPercent)) /
              3) *
              10,
          ) / 10,
        );
        // What the figures of the line stand for goes in words under the order (line-details.md, a sub-line): the number cells hold numbers only (rule 22b).
        // A line with nothing to say has no line: no "0 Cái, 0 %", no unit cost of nothing made.
        const wip = numberOf(row.endingWipQty) > 0;
        const wipText = wip
          ? [
              text('sub.ending', {
                qty: figure(numberOf(row.endingWipQty)),
                uom: unitName,
                percent,
              }),
              ...(noMoney
                ? []
                : [
                    text('sub.provisional', {
                      value: money(numberOf(row.provisionalCost)),
                    }),
                  ]),
            ].join(', ')
          : '';
        const unitText =
          !noMoney && numberOf(row.completedQty) > 0
            ? text('sub.unit', {
                value: figure(
                  Math.round(numberOf(row.actualUnitCost) * 100) / 100,
                ),
                uom: unitName,
              })
            : '';
        const endingButton = editable ? (
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto p-0 text-12! text-primary pointer-coarse:min-h-11'
            onClick={() => {
              setQty(plain(numberOf(row.endingWipQty)));
              setPercents({
                material: plain(numberOf(row.endingWipMaterialPercent)),
                labor: plain(numberOf(row.endingWipLaborPercent)),
                overhead: plain(numberOf(row.endingWipOverheadPercent)),
              });
              setEditing(row);
            }}
          >
            {text('ending.title')}
          </Button>
        ) : null;
        const buttonOnUnitLine = !wipText && Boolean(unitText);
        return (
          // DocLines pads every name cell by the ▸ slot that opens a line's sub-panel (-ml-[1.375rem] takes it back): this table has no sub-panel, so the text must start under the header's left edge.
          <span className='flex min-w-0 flex-col @min-[44rem]/record:-ml-[1.375rem]'>
            <RecordRefLink
              to={`${WORK_ORDER_PATH}/${encodeURIComponent(row.workOrderId)}`}
              number={order?.number || text('columns.order')}
              fallback={text('columns.order')}
            />
            <span className='text-12 text-muted-foreground break-words'>
              {textOf(order?.itemName)}
            </span>
            {unitText ? (
              <span className='text-12 text-muted-foreground break-words tabular-nums'>
                {unitText}
                {buttonOnUnitLine && endingButton ? <> {endingButton}</> : null}
              </span>
            ) : null}
            {wipText || (editable && !buttonOnUnitLine) ? (
              <span className='text-12 text-muted-foreground break-words tabular-nums'>
                {wipText}
                {wipText ? ' ' : null}
                {endingButton}
              </span>
            ) : null}
          </span>
        );
      }
      case 'opening':
        return number('opening', money(numberOf(row.openingWipValue)));
      case 'material':
        return (
          <span className='flex w-full flex-col items-end text-right'>
            {number('material', money(numberOf(row.directMaterialCost)))}
            {numberOf(row.excessLossQty) > 0 ? (
              <span className='text-12 text-muted-foreground'>
                {text('excess', { qty: figure(numberOf(row.excessLossQty)) })}
              </span>
            ) : null}
          </span>
        );
      case 'labor':
        return number('labor', money(numberOf(row.directLaborCost)));
      case 'overhead':
        return number('overhead', money(numberOf(row.overheadCost)));
      case 'ending':
        return number('ending', money(numberOf(row.endingWipValue)));
      case 'total':
        return (
          <strong className='tabular-nums'>
            {money(numberOf(row.totalCost))}
          </strong>
        );
      case 'made':
        return number('made', figure(numberOf(row.completedQty)));
      case 'uom':
        return <span>{uomName(textOf(row.uomId))}</span>;
      case 'variance':
        return number('variance', money(numberOf(row.variance)));
      default:
        return null;
    }
  };
  const footer = (column: DocLineColumn) => {
    const keyOf: Record<string, keyof CostingLine> = {
      opening: 'openingWipValue',
      material: 'directMaterialCost',
      labor: 'directLaborCost',
      overhead: 'overheadCost',
      ending: 'endingWipValue',
      total: 'totalCost',
      variance: 'variance',
    };
    // Same take-back as the order cell: the table pads the label past the ▸ slot, this table has no panel, so the label returns to the header's edge.
    if (column.key === 'order')
      return (
        <span className='@min-[44rem]/record:-ml-[1.375rem]'>
          {text('total')}
        </span>
      );
    if (noMoney) return null;
    const key = keyOf[column.key];
    return key ? (
      <span className='block w-full text-right tabular-nums'>
        {money(sum(lines, key))}
      </span>
    ) : null;
  };

  const cards: {
    key: string;
    title: string;
    value: string;
    note: string;
    ratio?: number;
  }[] = noMoney
    ? []
    : [
        {
          key: 'incurred',
          title: text('cards.incurred'),
          value: money(numberOf(record.totalIncurred)),
          note: text('cards.incurredNote', {
            labor: money(sum(lines, 'directLaborCost')),
            overhead: money(sum(lines, 'overheadCost')),
          }),
        },
        {
          key: 'hours',
          title: text('cards.capacity'),
          value: text('cards.hoursValue', {
            hours: figure(
              books.books?.capacity?.hours ?? sum(lines, 'workHours'),
            ),
          }),
          note: books.books?.capacity
            ? text('cards.capacityNote', {
                normal: figure(books.books.capacity.normalHours),
                value: money(sum(lines, 'unabsorbedOverhead')),
              })
            : text('cards.capacityNone'),
          ...(books.books?.capacity
            ? {
                ratio: Math.min(
                  1,
                  books.books.capacity.hours /
                    Math.max(books.books.capacity.normalHours, 1e-9),
                ),
              }
            : {}),
        },
        {
          key: 'total',
          title: text('cards.total'),
          value: money(sum(lines, 'totalCost')),
          note: text('cards.provisional', {
            value: money(sum(lines, 'provisionalCost')),
          }),
        },
        {
          key: 'variance',
          title: text('cards.variance'),
          value: money(numberOf(record.totalVariance)),
          note: text('cards.ending', {
            value: money(sum(lines, 'endingWipValue')),
          }),
        },
      ];

  return (
    <div data-slot='costing-orders' className='grid min-w-0 gap-4 py-4'>
      <dl
        data-slot='costing-facts'
        className='flex min-w-0 flex-wrap gap-x-6 gap-y-1 text-sm'
      >
        {[
          [
            text('period'),
            `${dayText(textOf(record.periodFrom))} - ${dayText(textOf(record.periodTo))}`,
          ],
          [
            text('costCenter'),
            textOf(
              page.bundle.refs?.catalogs?.costCenter?.[
                textOf(record.costCenterId)
              ]?.name,
            ),
          ],
          [text('regime'), framework.toUpperCase()],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className='flex gap-2'>
              <dt className='text-muted-foreground'>{label}</dt>
              <dd className='font-medium'>{value}</dd>
            </div>
          ))}
      </dl>
      {cards.length > 0 && lines.length > 0 ? (
        <div className='grid min-w-0 gap-3 @min-[44rem]/record:grid-cols-2 @min-[66rem]/record:grid-cols-4'>
          {cards.map((card) => (
            <div
              key={card.key}
              className='min-w-0 rounded-lg border bg-card p-3'
            >
              <p className='text-13 text-muted-foreground'>{card.title}</p>
              <p className='text-xl font-semibold tabular-nums'>{card.value}</p>
              {card.ratio !== undefined ? (
                <div
                  role='progressbar'
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(card.ratio * 100)}
                  className='my-1 h-1.5 w-full overflow-hidden rounded-full bg-muted'
                >
                  <div
                    className='h-full rounded-full bg-primary'
                    style={{ width: `${Math.round(card.ratio * 100)}%` }}
                  />
                </div>
              ) : null}
              <p className='text-12 text-muted-foreground break-words'>
                {card.note}
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {lines.length === 0 ? (
        <p className='rounded-lg border px-4 py-3 text-sm text-muted-foreground'>
          {draft ? text('notRun') : text('noLines')}
        </p>
      ) : (
        <DocLines<Row>
          mode='view'
          tableId={`documents.${COSTING_KEY}.lines`}
          rows={lines}
          columns={columns}
          renderCell={(row, column) => (
            <div
              className={
                column.key === 'order'
                  ? 'min-w-0'
                  : 'flex min-h-8 w-full items-center justify-end'
              }
            >
              {cell(row, column)}
            </div>
          )}
          footer={noMoney ? undefined : footer}
          cellDeps={[t, i18n.language, lines, editable, noMoney, uoms.rows]}
          rowLabel={(_row, index) => text('rowLabel', { number: index + 1 })}
          rowTitle={(row) => orderOf(row.workOrderId)?.number ?? ''}
        />
      )}
      {draft && editable ? (
        <div className='flex flex-wrap items-center gap-3'>
          <Button
            type='button'
            variant='outline'
            disabled={busy}
            onClick={() => void run()}
            className='pointer-coarse:min-h-11'
          >
            <RefreshCw data-icon='inline-start' aria-hidden />
            {lines.length > 0 ? text('runAgain') : text('run')}
          </Button>
          <span className='text-13 text-muted-foreground'>
            {text('runHint')}
          </span>
        </div>
      ) : null}
      <DocDialog
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        size='sm'
        kind={text('ending.kind')}
        title={
          orderOf(editing?.workOrderId ?? '')?.number ?? text('ending.title')
        }
        busy={busy}
        primary={{
          label: text('ending.save'),
          onSelect: () => void saveEnding(),
          disabled: busy,
        }}
      >
        <div className='grid gap-3'>
          <p className='text-13 text-muted-foreground'>{text('ending.hint')}</p>
          <label className='grid gap-1 text-sm font-medium'>
            {text('columns.endingQty')}
            <NumberCell
              id='costing-ending-qty'
              value={qty}
              onChange={setQty}
              unit='number'
              label={text('columns.endingQty')}
              className='w-full min-w-0 pointer-coarse:h-11'
            />
          </label>
          {(['material', 'labor', 'overhead'] as const).map((part) => (
            <label key={part} className='grid gap-1 text-sm font-medium'>
              {text(`ending.percent.${part}`)}
              <NumberCell
                id={`costing-ending-percent-${part}`}
                value={percents[part]}
                onChange={(next) =>
                  setPercents((before) => ({ ...before, [part]: next }))
                }
                unit='number'
                label={text(`ending.percent.${part}`)}
                className='w-full min-w-0 pointer-coarse:h-11'
              />
            </label>
          ))}
        </div>
      </DocDialog>
    </div>
  );
}

function CostingRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const listTo = `${COSTING_PATH}${withoutRecordTab(search)}`;
  // The two books show money: they belong to the information group "Giá và chi phí", and Kế toán on.
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${COSTING_KEY}`,
  );
  const noMoney = useNoMoney(described.data?.data, 'totalIncurred');
  const framework = useAccountingFramework() ?? 'tt99';
  const codes = FORM_CODES[framework];
  return (
    <DocumentRecordDrawer
      type={COSTING_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      icon={Calculator}
      tone='amber'
      list={{ label: t('manufacturingScreens.costing.title'), to: listTo }}
      recordHref={(other) =>
        `${COSTING_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={(current) => textOf(current.record.number)}
      badges={(current) => (
        <PaperChip status={textOf(current.record.status) || 'draft'} />
      )}
      singleStatus={() => true}
      sideColumn={false}
      blocks={[
        'quickActions',
        'approval',
        'assignments',
        'owner',
        'attachments',
      ]}
      comments
      createItems={() => []}
      tabs={[
        {
          value: 'orders',
          label: t('manufacturingScreens.costing.tabOrders'),
          content: (page) => <OrdersTab page={page} />,
        },
        ...(noMoney
          ? []
          : [
              {
                value: 'card',
                label: t('manufacturingScreens.costing.books.tabCard', {
                  code: codes.card,
                }),
                content: (page: RecordPageContextValue) => (
                  <CardsTab page={page} />
                ),
              },
              {
                value: 'ledger',
                label: t('manufacturingScreens.costing.books.tabLedger', {
                  code: codes.ledger,
                }),
                content: (page: RecordPageContextValue) => (
                  <LedgerTab page={page} />
                ),
              },
            ]),
      ]}
      watch={[`documents/${COSTING_KEY}`]}
    />
  );
}

/** A costing's drawer over its list. */
export function CostingRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <CostingRecord key={id} id={id} />;
}
