/**
 * The view of a confirmed paper of a work order in a project of short forms (`xem-xuat-nguyen-lieu`, `xem-nhap-thanh-pham`): the
 * order and the warehouses at the left; at the right what came out (an entry), the lines against what the order asks, and the
 * money for those who may see it (the server leaves it out of the record for the others).
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Warehouse } from 'lucide-react';
import { useContext, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  ShortTotals,
  ShortFacts,
  ShortItem,
  ShortMore,
  ShortTable,
} from '#components/short-form';
import { ViewSlotsContext } from '#components/short-form/view-slots';
import { ViewDone, ViewFact } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';
import { ItemThumb } from '#components/item-photo';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { usePapersWithPage } from '../../../project/dtvina/work-order/card-links.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { WarehouseRow } from '../../stock/entry/short.js';
import { MadeHead } from '../short/parts.js';
import { itemsLabel, WORK_ORDER_PATH } from '../work-order/model.js';
import {
  ENTRY_KEY,
  kindOfRecord,
  TRANSFER_KEY,
  type PaperType,
} from './model.js';

type Row = Record<string, unknown>;

const linesOf = (record: Row | undefined, key: string): readonly Row[] => {
  const lines = record?.lines as Record<string, readonly Row[]> | undefined;
  return lines?.[key] ?? [];
};

/** The work order of a paper, with its lines: what each material asks. */
function useOrder(record: Row): Row | undefined {
  const id = textOf(record.workOrderId);
  return useListData<{ data: Row }>(
    `documents/workOrder/records/${encodeURIComponent(id)}`,
    { active: id !== '' },
  ).data?.data;
}

function useFigure(): (value: unknown) => string {
  const { i18n } = useTranslation();
  return (value) =>
    formatAmount(
      String(Math.round(numberOf(value) * 1000) / 1000),
      i18n.language,
    );
}

/** Money is read in whole dong (mock xem-nhap-thanh-pham); quantities keep their decimals. */
function useMoney(): (value: unknown) => string {
  const figure = useFigure();
  return (value) => figure(Math.round(numberOf(value)));
}

export function PaperViewLeft({
  type,
  page,
}: {
  readonly type: PaperType;
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const text = (key: string): string =>
    t(`manufacturingShort.paperView.${key}`);
  const record = page.bundle.record as Row;
  const order = useOrder(record);
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const warehouses = useCatalogRows('warehouse');
  const figure = useFigure();
  const refs = page.bundle.refs?.catalogs;
  const warehouse = (id: unknown): string =>
    textOf(refs?.warehouse?.[textOf(id)]?.name) || warehouses.name(textOf(id));
  const orderId = textOf(record.workOrderId);
  const itemId = textOf(record.itemId) || textOf(order?.itemId);
  const entry = type === ENTRY_KEY;
  const transfer = type === TRANSFER_KEY;
  // Each row may take from its own warehouse: the head's box then says how many there are.
  const places = (field: string, head: unknown): string => {
    const ids = [
      ...new Set(
        linesOf(record, 'items')
          .map((row) => textOf(row[field]))
          .filter(Boolean),
      ),
    ];
    if (ids.length > 1)
      return t('manufacturingShort.paperView.warehouses', {
        count: ids.length,
      });
    return warehouse(ids[0] ?? head);
  };
  const day = (value: unknown): string =>
    textOf(value) ? dayText(textOf(value).slice(0, 10)) : '';
  // An order of several goods keeps their names on separate lines and their pictures on its products (#219).
  const goods = entry || !order ? [] : linesOf(order, 'products');
  const several = goods.length > 1;
  const made = (
    <div data-mfg-made className='grid gap-0.5'>
      <b className='text-xl'>
        {items.name(itemId) || itemsLabel(order?.itemName, t)}
      </b>
      <span className='text-13 text-muted-foreground'>
        {t('manufacturingShort.paperView.forOrder')}{' '}
        <Link
          className='text-primary whitespace-nowrap pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
          to={`${WORK_ORDER_PATH}/${encodeURIComponent(orderId)}`}
        >
          {textOf(order?.number)}
        </Link>
        {!entry && order
          ? `, ${figure(order.qty)} ${uoms.name(textOf(order.uomId))}`
          : null}
      </span>
    </div>
  );
  return (
    <>
      {several ? (
        <div data-mfg-head>
          <div data-mfg-picture className='flex! justify-center gap-3 p-3'>
            {goods.slice(0, 3).map((row) => {
              const picture = items.byId.get(textOf(row.itemId))?.imageFileId;
              return (
                <ItemThumb
                  key={textOf(row.id)}
                  itemId={textOf(row.itemId)}
                  fileId={typeof picture === 'string' ? picture : null}
                  size={84}
                  className='rounded-xl'
                />
              );
            })}
          </div>
          {made}
        </div>
      ) : (
        <MadeHead itemId={itemId || textOf(goods[0]?.itemId)}>{made}</MadeHead>
      )}
      {transfer ? (
        <section data-short-party>
          <div className='grid gap-3'>
            {(
              [
                [
                  'from',
                  places('sourceWarehouseId', record.fromWarehouseId),
                  'orange',
                ],
                [
                  'to',
                  places('targetWarehouseId', record.toWarehouseId),
                  'green',
                ],
              ] as const
            ).map(([key, name, tone]) =>
              name ? (
                <WarehouseRow
                  key={key}
                  tone={
                    tone === 'orange'
                      ? 'bg-tone-orange-surface text-tone-orange-foreground'
                      : 'bg-tone-green-surface text-tone-green-foreground'
                  }
                  icon={<Warehouse />}
                  label={
                    // A return names its warehouses as its form does ("Trả từ", "Về kho").
                    transfer && kindOfRecord(record) === 'return'
                      ? t(
                          `manufacturingShort.paper.${key === 'from' ? 'returnFrom' : 'returnTo'}`,
                        )
                      : text(key)
                  }
                >
                  <span data-short-party-plain>{name}</span>
                </WarehouseRow>
              ) : null,
            )}
          </div>
        </section>
      ) : null}
      <ShortFacts>
        {transfer ? (
          <ViewFact label={t('manufacturingShort.paper.kinds')}>
            {t(`manufacturingShort.paper.kind.${kindOfRecord(record)}`)}
          </ViewFact>
        ) : null}
        {transfer ? null : (
          <ViewFact label={text('materialsAt')}>
            {places('sourceWarehouseId', record.fromWarehouseId)}
          </ViewFact>
        )}
        {entry ? (
          <ViewFact label={text('into')}>
            {warehouse(record.toWarehouseId)}
          </ViewFact>
        ) : null}
        <ViewFact label={text(entry ? 'entryDate' : 'date')}>
          {day(record.postingDate)}
        </ViewFact>
        {entry ? (
          <>
            <ViewFact label={text('batch')}>{textOf(record.batchNo)}</ViewFact>
            <ViewFact label={text('expiry')}>{day(record.expiryDate)}</ViewFact>
          </>
        ) : null}
        <ViewFact label={text('note')} empty={text('noNote')}>
          {textOf(record.remarks)}
        </ViewFact>
        <ShortMore title={t('manufacturingShort.view.info')} />
      </ShortFacts>
    </>
  );
}

function Figure({
  label,
  value,
  unit,
  tone,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly unit?: ReactNode;
  readonly tone?: string;
}): ReactElement {
  return (
    <div className='min-w-0 px-4 py-3'>
      <p className='text-13 text-muted-foreground'>{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${tone ?? ''}`}>
        {value}
        {unit ? (
          <span className='ml-1.5 text-sm font-normal text-muted-foreground'>
            {unit}
          </span>
        ) : null}
      </p>
    </div>
  );
}

export function PaperViewMain({
  type,
  page,
  description,
}: {
  readonly type: PaperType;
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingShort.paperView.${key}`, options);
  const foot = useContext(ViewSlotsContext)?.total;
  const record = page.bundle.record as Row;
  const order = useOrder(record);
  const uoms = useCatalogRows('uom');
  const items = useCatalogRows('item');
  const figure = useFigure();
  const money = useMoney();
  // Cost is the stock's own valuation, not the books': who may see it is the price group alone (the server leaves the fields
  // out of the description and of the record for the others), with Kế toán on or off.
  const noMoney = !description.fields.some(
    (field) => field.name === 'totalAmount',
  );
  const noStock = useFeatureOff('stock');
  const entry = type === ENTRY_KEY;
  const returned = type === TRANSFER_KEY && kindOfRecord(record) === 'return';
  const rows = linesOf(record, 'items').map(
    (row, index): Row & { readonly id: string } => ({
      ...row,
      id: textOf(row.id) || String(index),
    }),
  );
  const costs = linesOf(record, 'costs').filter(
    (row) => numberOf(row.amount) !== 0,
  );

  // What the order asks of each item and what has been issued to it.
  const asked = new Map<string, { required: number; issued: number }>();
  for (const line of linesOf(order, 'items')) {
    const id = textOf(line.itemId) || textOf(line.itemCode);
    const held = asked.get(id) ?? { required: 0, issued: 0 };
    asked.set(id, {
      required: held.required + numberOf(line.requiredQty),
      issued: held.issued + numberOf(line.transferredQty),
    });
  }
  const made = numberOf(record.fgCompletedQty);
  const spoiled = numberOf(record.processLossQty);
  const good = Math.max(made - spoiled, 0);
  const planned = numberOf(order?.qty);
  const due = useListData<{ data: Readonly<Record<string, number>> }>(
    `manufacturing/papers/manufactureEntry/${encodeURIComponent(textOf(record.id))}/standard`,
    {
      active: entry && !noStock,
      scopes: [`documents/${ENTRY_KEY}`],
    },
  ).data?.data;
  const unit = uoms.name(textOf(record.uomId) || textOf(order?.uomId));

  // Whole đồng, as they are shown, so that the parts add up to the value exactly: the lines of this paper, the material
  // consumption papers had already taken, the machines' hours and the extra costs.
  const whole = (value: unknown): number => Math.round(numberOf(value));
  const linesPart = rows.reduce(
    (sum, row) => sum + whole((row as Row).amount),
    0,
  );
  const valued = numberOf(record.totalAmount) > 0;
  const extraPart = costs.reduce((sum, row) => sum + whole(row.amount), 0);
  // What the rounding leaves over goes to a figure nobody can add up on the screen: the consumption, else the hours.
  const rest = valued ? whole(record.totalAmount) - extraPart : linesPart;
  const consumedBefore = valued && numberOf(record.consumptionValue) > 0;
  const hasHours = whole(record.operatingCost) !== 0;
  const operating =
    !valued || !hasHours
      ? whole(record.operatingCost)
      : consumedBefore
        ? whole(record.operatingCost)
        : rest - linesPart;
  const materialPart = consumedBefore || hasHours ? linesPart : rest;
  const priorPart = consumedBefore ? rest - linesPart - operating : 0;

  const manySources =
    !entry &&
    new Set(
      rows.map((row) => textOf((row as Row).sourceWarehouseId)).filter(Boolean),
    ).size > 1;
  const warehouses = useCatalogRows('warehouse');

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: text('material'),
      role: 'name',
      width: 'minmax(12rem,1fr)',
      keepFloor: true,
    },
    ...(manySources
      ? [
          {
            key: 'from',
            header: text('from'),
            role: 'text' as const,
            width: 'minmax(8rem,12rem)',
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'qty',
      header: text(entry ? 'used' : 'qty'),
      role: 'quantity',
      width: '6.5rem',
      card: 'pair',
    },
    {
      key: 'uom',
      header: text('uom'),
      role: 'text',
      width: '4.5rem',
      card: 'pair',
    },
    ...(rows.some((row) => textOf((row as Row).batchNo))
      ? [
          {
            key: 'lot',
            header: text('lot'),
            role: 'text' as const,
            width: 'minmax(7.75rem,9rem)',
            card: 'pair' as const,
          },
        ]
      : []),
    ...(noStock || returned || (entry && !(planned > 0))
      ? []
      : [
          {
            key: 'against',
            header: text(entry ? 'against' : 'issued'),
            role: 'text' as const,
            width: '13rem',
            // The phone sentence names itself: a heading before it would say the words twice.
            cardBare: true,
          },
        ]),
    ...(noMoney
      ? []
      : [
          {
            key: 'rate',
            header: text('rate'),
            role: 'quantity' as const,
            width: '7rem',
            card: 'pair' as const,
          },
          {
            key: 'amount',
            header: text('amount'),
            role: 'quantity' as const,
            width: '8rem',
            card: 'pair' as const,
          },
        ]),
  ];

  const against = (row: Row): ReactNode => {
    const held = asked.get(textOf(row.itemId));
    if (!held) return null;
    // One material may stand on several lines, a batch each: what the order says of it is held against all of them and
    // written once. A phone's card says each line's own quantity, which its other columns do not.
    const same = rows.filter(
      (other) => textOf(other.itemId) === textOf(row.itemId),
    );
    const first = same[0]?.id === row.id;
    const own = (): ReactNode => (
      <span className='tabular-nums'>
        {`${figure(row.qty)} ${uoms.name(textOf(row.uomId))}`}
      </span>
    );
    const several = same.length > 1;
    if (several && !first) return foot ? own() : null;
    const lead = (node: ReactNode): ReactNode =>
      foot && several ? (
        <span className='grid gap-1'>
          {own()}
          {node}
        </span>
      ) : (
        node
      );
    if (entry) {
      const used = same.reduce(
        (sum, other) =>
          sum + numberOf(other.qty) * (numberOf(other.conversionFactor) || 1),
        0,
      );
      // As the new entry was filled (#313): the server rounds on the whole order, not paper by paper.
      const standard = due?.[textOf(row.itemId)];
      if (standard === undefined) return foot ? own() : null;
      const more = Math.round((used - standard) * 1e6) / 1e6;
      return lead(
        <ViewDone
          done={
            foot && !several
              ? text('usedLine', {
                  qty: figure(row.qty),
                  unit: uoms.name(textOf(row.uomId)),
                  standard: figure(standard),
                })
              : text('standard', { qty: figure(standard) })
          }
          left={
            Math.abs(more) < 1e-6
              ? text('exact')
              : text(more > 0 ? 'more' : 'less', {
                  qty: figure(Math.abs(more)),
                })
          }
          // Used past the standard is amber, not done.
          className={more > 1e-6 ? 'mfg-over' : undefined}
          percent={
            standard > 0
              ? Math.min(((standard + more) / standard) * 100, 100)
              : 100
          }
        />,
      );
    }
    const left = held.required - held.issued;
    return lead(
      <ViewDone
        done={
          foot && !several
            ? text('issuedLine', {
                qty: figure(row.qty),
                unit: uoms.name(textOf(row.uomId)),
                done: figure(held.issued),
                total: figure(held.required),
              })
            : text('of', {
                done: figure(held.issued),
                total: figure(held.required),
              })
        }
        left={left > 1e-6 ? text('left', { qty: figure(left) }) : text('full')}
        percent={held.required > 0 ? (held.issued / held.required) * 100 : 100}
      />,
    );
  };

  const totalLabel = text(
    entry ? 'valueIn' : returned ? 'valueBack' : 'valueOut',
  );
  return (
    <div className='mfg-short mfg-wo mfg-paper-read grid min-w-0 gap-4'>
      {entry ? (
        <div
          data-slot='paper-view-result'
          className='grid min-w-0 grid-cols-2 divide-x overflow-hidden rounded-[10px] border bg-card md:grid-cols-4'
        >
          <Figure
            label={text('good')}
            value={figure(good)}
            unit={unit}
            tone='text-(--status-success)'
          />
          <Figure
            label={text('spoiled')}
            value={figure(spoiled)}
            unit={unit}
            tone={spoiled > 0 ? 'text-destructive' : undefined}
          />
          <Figure
            label={text('made')}
            value={figure(made)}
            unit={
              planned > 0
                ? text('onTotal', { qty: figure(planned), unit })
                : unit
            }
          />
          <Figure
            label={text('yield')}
            value={
              made > 0
                ? `${formatAmount(String(Math.round((good / made) * 1000) / 10), i18n.language)}%`
                : ''
            }
          />
        </div>
      ) : null}
      <ShortTable>
        <DocLines<Row & { readonly id: string }>
          mode='view'
          short
          // The lot is on the card too: it is what the person checks against the drum. The quantity is inside the
          // "against" sentence where there is one.
          shortCardColumns={[
            ...(columns.some((column) => column.key === 'against')
              ? ['lot', 'against']
              : ['qty', 'lot']),
            ...(noMoney ? [] : ['amount']),
          ]}
          tableId={`documents.${type}.view`}
          rows={rows}
          columns={columns}
          renderCell={(row, column) => {
            switch (column.key) {
              case 'item':
                return (
                  <ShortItem
                    itemCode={textOf(row.itemId)}
                    title={
                      items.name(textOf(row.itemId)) || textOf(row.itemName)
                    }
                  >
                    <span className='truncate font-medium'>
                      {items.name(textOf(row.itemId)) || textOf(row.itemName)}
                    </span>
                  </ShortItem>
                );
              case 'from':
                return (
                  <span>{warehouses.name(textOf(row.sourceWarehouseId))}</span>
                );
              case 'lot':
                return (
                  <span className='whitespace-nowrap'>
                    {textOf(row.batchNo)}
                  </span>
                );
              case 'qty':
                return (
                  <span className='font-semibold tabular-nums'>
                    {figure(row.qty)}
                  </span>
                );
              case 'uom':
                return <span>{uoms.name(textOf(row.uomId))}</span>;
              case 'against':
                return against(row);
              case 'rate':
                return <span className='tabular-nums'>{money(row.rate)}</span>;
              case 'amount':
                return (
                  <span className='font-semibold tabular-nums'>
                    {money(row.amount)}
                  </span>
                );
              default:
                return null;
            }
          }}
          cellDeps={[
            t,
            i18n.language,
            order,
            items.rows,
            uoms.rows,
            warehouses.rows,
          ]}
          rowLabel={(_row, index) => text('row', { number: index + 1 })}
          rowTitle={(row) => items.name(textOf(row.itemId))}
        />
      </ShortTable>
      {noMoney ? null : entry ? (
        // The parts add up to the value the stock came in at: material, the machines' hours, the extra costs.
        <ShortTotals
          slot='paper-view-money'
          cells={[
            materialPart !== 0 && {
              key: 'material',
              label: text('materialCost'),
              value: money(materialPart),
            },
            priorPart !== 0 && {
              key: 'consumed',
              label: text('consumedBefore'),
              value: money(priorPart),
            },
            operating !== 0 && {
              key: 'operating',
              label: text('operationCost'),
              value: money(operating),
            },
            ...costs.map((cost, index) => ({
              key: textOf(cost.id) || `cost-${index}`,
              label: textOf(cost.description),
              value: money(cost.amount),
            })),
          ]}
          after={[
            good > 0 && {
              key: 'perUnit',
              label: text('perUnit', { unit }),
              value: money(numberOf(record.totalAmount) / good),
            },
          ]}
          total={{
            key: 'total',
            label: totalLabel,
            value: `${money(record.totalAmount)} đ`,
          }}
        />
      ) : foot ? (
        // A phone says it on the screen's foot, above the button (mock `xem-dien-thoai`).
        createPortal(
          <div data-short-total data-short-grand>
            <span data-short-total-label>{totalLabel}</span>
            <b>{`${money(record.totalAmount)} đ`}</b>
          </div>,
          foot,
        )
      ) : (
        <ShortTotals
          slot='paper-view-money'
          total={{
            key: 'total',
            label: totalLabel,
            value: `${money(record.totalAmount)} đ`,
          }}
        />
      )}
    </div>
  );
}

/** The papers and cards around this one: the order first, with a link to each the person may open. */
export function PaperViewLinks({
  page,
  paths: asked,
}: {
  readonly page: RecordPageContextValue;
  readonly paths: Readonly<Record<string, string>>;
}): ReactElement {
  const { t } = useTranslation();
  // Project edition: dtvina, a job card has no page.
  const paths = usePapersWithPage(asked);
  const related = [
    ...page.bundle.related.ancestors,
    ...page.bundle.related.descendants,
  ];
  if (!related.length)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('manufacturingShort.paperView.noLinks')}
      </p>
    );
  return (
    <dl className='divide-y' data-slot='paper-links'>
      {related.map((item) => {
        const path = item.forbidden ? undefined : paths[item.type];
        return (
          <div
            key={`${item.type}:${item.id}`}
            className='flex min-h-11 flex-wrap items-center gap-x-3 py-2 text-13'
          >
            <dt className='min-w-36 text-muted-foreground'>
              {t(`manufacturingShort.paperView.types.${item.type}`, {
                defaultValue: item.type,
              })}
            </dt>
            <dd>
              {path ? (
                <Link
                  className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                  to={`${path}/${encodeURIComponent(String(item.id))}`}
                >
                  {item.number}
                </Link>
              ) : (
                item.number
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
