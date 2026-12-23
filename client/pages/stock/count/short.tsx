/**
 * The short form of the stock count (Kiểm kê) and of the opening stock (Tồn đầu kỳ) on the shared frame (mb-moi-kiem-ke,
 * mb-moi-ton-dau-ky; de-bai-kho.md, mục 2 and 3). What is saved is what the full form saves; the figures shown before
 * confirming are the ones the server derives (`model.ts`).
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, ClipboardPaste, Search, Warehouse } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { BarcodeTag } from '#components/barcode-tag';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocLines,
  focusDocField,
  useOpenRowControl,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import type { DescribedField } from '#components/document-list';
import { ScanInput } from '#components/scan-input';
import {
  SHORT_WIDTH,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortNotices,
  ShortSwitch,
  ShortTable,
  ShortToolbar,
  ShortTotals,
} from '#components/short-form';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import { TimeInput } from '#components/time-input';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useErpSettings } from '#hooks/use-erp-settings';
import { useLatest } from '#hooks/use-latest';
import { useFeatureOff } from '#lib/features';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { BatchCell } from '../batch-cell.js';
import { useCatalogRows } from '../catalog-rows.js';
import { WarehouseRow } from '../entry/short.js';
import { SerialCell } from '../trace/serial-cell.js';
import { serialList } from '../trace/serial-list.js';
import { useBatchTracked } from '../use-batch-tracked.js';
import { useSerialTracked } from '../use-serial-tracked.js';
import { COUNT_KEY, DRAFT_ENTRIES_PATH } from '../voucher-config.js';
import { FetchDialog, type FetchAnswer } from './fetch-dialog.js';
import type { CountFieldsProps } from './fields.js';
import {
  figuresOf,
  keeps,
  mergeFetched,
  numberOf,
  totalsOf,
  type CountFilter,
  type FetchedRow,
} from './model.js';
import { PasteDialog } from './paste-dialog.js';

const newKey = (at: number): string => `new-count-${Date.now()}-${at}`;

export function ShortCountFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  recordId,
  bar,
  openFetch,
}: CountFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const language = i18n.language;
  const draftNow = useLatest(draft);
  const values = draft.values;
  const rows = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const opening = values.purpose === 'openingStock';
  const barcodesOff = useFeatureOff('itemBarcodes');
  const scanSetting = useErpSettings('stock')?.showBarcodeField === false;
  const hasScan = !barcodesOff && !scanSetting;
  const scanMode = !barcodesOff && !opening && values.scanMode === 'true';
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const catalog = useCatalogRows('item');
  const codes = rows.map((row) => row.values.itemCode ?? '');
  const batchItems = useBatchTracked(codes);
  const serialItems = useSerialTracked(codes);
  const showBatch =
    batchItems.size > 0 || rows.some((row) => Boolean(row.values.batchNo));
  const showSerial =
    serialItems.size > 0 || rows.some((row) => Boolean(row.values.serialNo));
  const openRow = useOpenRowControl();
  const [filter, setFilter] = useState<CountFilter>('all');
  const [query, setQuery] = useState('');
  // The row being typed in stays on screen whatever the filter, until its cell is left.
  const [pinned, setPinned] = useState('');
  const [fetching, setFetching] = useState(Boolean(openFetch));
  const [pasting, setPasting] = useState<string>();
  const [drafts, setDrafts] = useState<FetchAnswer['drafts']>([]);

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () => description.lines.find((line) => line.key === 'items')?.fields ?? [],
    [description],
  );
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  // Without "Giá mua, giá vốn" the description carries no money field: no money column or figure is drawn.
  const priced = Boolean(lineField('valuationRate'));
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), language);
  const decimal = (value: number): string =>
    formatAmount(String(Math.round(value * 1000) / 1000), language);
  const signed = (value: number, text: (v: number) => string): string =>
    value > 0 ? `+${text(value)}` : text(value);
  const warehouse = values.setWarehouse ?? '';
  const nameOf = (row: LineDraft): string =>
    row.values.itemName ||
    refs?.item?.[row.values.itemCode ?? '']?.name ||
    catalog.name(row.values.itemCode);

  const commit = (next: CatalogDraft): void => onChange?.(next);
  const setRows = (next: readonly LineDraft[]): void => {
    const now = draftNow();
    commit({ ...now, lines: { ...now.lines, items: next } });
  };
  const patch = (key: string, more: Readonly<Record<string, string>>): void =>
    setRows(
      (draftNow().lines.items ?? []).map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...more } } : row,
      ),
    );
  const setValues = (more: Readonly<Record<string, string>>): void => {
    const now = draftNow();
    commit({ ...now, values: { ...now.values, ...more } });
  };
  const setWarehouse = (next: string): void => {
    const now = draftNow();
    const before = now.values.setWarehouse ?? '';
    commit({
      ...now,
      values: { ...now.values, setWarehouse: next },
      // The opening stock: the lines that follow the common warehouse move with it.
      lines:
        now.values.purpose === 'openingStock'
          ? {
              ...now.lines,
              items: (now.lines.items ?? []).map((row) =>
                !row.values.warehouse || row.values.warehouse === before
                  ? { ...row, values: { ...row.values, warehouse: next } }
                  : row,
              ),
            }
          : now.lines,
    });
  };

  /** The book figure of one line of a count, read the way "Lấy hàng từ kho" reads it. */
  const loadBook = async (
    key: string,
    itemCode: string,
    place: string,
    batch: string,
  ): Promise<void> => {
    if (!itemCode || !place) return;
    try {
      const { data } = await api.request<{ data: FetchAnswer }>({
        path: 'stock/reconciliations/fetch',
        method: 'POST',
        json: { warehouse: place, items: [itemCode], skipZero: false },
      });
      const found = data.rows.find(
        (row: FetchedRow) =>
          row.itemCode === itemCode && (row.batchNo ?? '') === batch,
      );
      patch(key, {
        bookQty: String(found?.bookQty ?? 0),
        bookRate: String(found?.valuationRate ?? 0),
        // The figures of the saved line are of its old item or lot.
        currentQty: '',
        currentValuationRate: '',
      });
    } catch {
      // The server reads the book figure again at saving.
    }
  };

  const pickItem = (key: string, id: string): void => {
    const held = (draftNow().lines.items ?? []).find((row) => row.key === key);
    const place = held?.values.warehouse || draftNow().values.setWarehouse || '';
    patch(key, {
      itemCode: id,
      itemName: catalog.name(id),
      batchNo: '',
      serialNo: '',
      warehouse: place,
    });
    if (!id) return;
    void api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/item/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        patch(key, {
          stockUom: typeof data.uom === 'string' ? data.uom : '',
          itemName: typeof data.name === 'string' ? data.name : '',
        });
        if (!opening && !scanMode) void loadBook(key, id, place, '');
      })
      .catch(() => undefined);
  };

  const addRow = (): void =>
    setRows([
      ...(draftNow().lines.items ?? []),
      {
        key: newKey(rows.length),
        values: opening && warehouse ? { warehouse } : {},
      },
    ]);
  useTrailingBlank(
    opening,
    rows.length ? (rows[rows.length - 1].values.itemCode ?? '') : undefined,
    rows.length,
    addRow,
  );

  // ---- The other drafts that touch the warehouse: their stock is not in the books yet --------------------------------------------
  const firstItem = rows.find((row) => row.values.itemCode)?.values.itemCode;
  useEffect(() => {
    if (!warehouse || !firstItem) return;
    let current = true;
    void api
      .request<{ data: FetchAnswer }>({
        path: 'stock/reconciliations/fetch',
        method: 'POST',
        json: { warehouse, items: [firstItem] },
      })
      .then(({ data }) => {
        if (current) setDrafts(data.drafts);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, warehouse, firstItem]);
  const others = drafts.filter((item) => item.id !== recordId);

  // ---- Counting -----------------------------------------------------------------------------------------------------------------
  const totals = totalsOf(rows);
  const indexOf = (key: string): number =>
    rows.findIndex((row) => row.key === key);
  const needle = query.trim().toLowerCase();
  const shown = opening
    ? rows
    : rows.filter(
        (row) =>
          row.key === pinned ||
          !row.values.itemCode ||
          (keeps(row, filter) &&
            (!needle || nameOf(row).toLowerCase().includes(needle))),
      );
  const countedId = (key: string): string =>
    fieldId(idPrefix, `items-${indexOf(key)}-counted`);
  const focusCounted = (id: string): void => {
    window.setTimeout(() => {
      const box = document.getElementById(id);
      box?.scrollIntoView({ block: 'nearest' });
      box?.focus();
      if (box instanceof HTMLInputElement) box.select();
    }, 80);
  };
  const nextUncounted = (key: string): void => {
    const at = indexOf(key);
    const after = [...rows.slice(at + 1), ...rows.slice(0, at)];
    const next = after.find(
      (row) => row.values.itemCode && (row.values.qty ?? '') === '',
    );
    if (next) focusCounted(countedId(next.key));
  };
  const onType = useCallback((text: string) => setQuery(text), []);

  // ---- Cells --------------------------------------------------------------------------------------------------------------------
  const quiet = (words: string): ReactElement => (
    <span className='text-muted-foreground'>{words}</span>
  );
  const renderCell = (
    row: LineDraft & { readonly id: string },
    column: DocLineColumn,
  ): ReactNode => {
    const figures = figuresOf(row);
    const at = indexOf(row.key);
    const id = fieldId(idPrefix, `items-${at}-${column.key}`);
    const code = row.values.itemCode ?? '';
    const invalid = (name: string): boolean =>
      Boolean(problems[`lines.items.${at}.${name}`]);
    switch (column.key) {
      case 'item': {
        const field = lineField('itemCode');
        const picking = field && (opening ? !row.values.barcode : !code);
        return (
          <ShortItem itemCode={code} title={nameOf(row)}>
            {picking ? (
              <DocControl
                docType={COUNT_KEY}
                field={field}
                line='items'
                id={id}
                label={t(field.title)}
                value={code}
                onChange={(next) => pickItem(row.key, next)}
                head={row.values}
                refs={refs}
                invalid={invalid('itemCode')}
                clearable={false}
                bare
                placeholder={t('stockScreens.count.lines.pickItem')}
              />
            ) : (
              <span data-short-item-name>{nameOf(row)}</span>
            )}
            <BarcodeTag code={row.values.barcode} />
          </ShortItem>
        );
      }
      case 'batch':
        if (!code || !batchItems.has(code))
          return quiet(row.values.batchNo ?? '');
        return (
          <BatchCell
            id={id}
            itemCode={code}
            warehouse={row.values.warehouse || warehouse}
            value={row.values.batchNo ?? ''}
            onChange={(next) => {
              patch(row.key, { batchNo: next });
              if (!opening && !scanMode)
                void loadBook(
                  row.key,
                  code,
                  row.values.warehouse || warehouse,
                  next,
                );
            }}
            canCreate={opening}
            invalid={invalid('batchNo')}
            label={t('stockScreens.entry.batch.label')}
          />
        );
      case 'serial': {
        if (!code || !serialItems.has(code))
          return row.values.serialNo
            ? quiet(String(serialList(row.values.serialNo).length))
            : null;
        const surplus = opening || figures.diffQty > 0;
        const asked = opening
          ? numberOf(row.values.qty)
          : Math.abs(figures.diffQty);
        return (
          <SerialCell
            itemCode={code}
            warehouse={row.values.warehouse || warehouse}
            qty={asked}
            value={row.values.serialNo ?? ''}
            onChange={(next) => patch(row.key, { serialNo: next })}
            receives={surplus}
            invalid={invalid('serialNo')}
            editable={asked > 0}
          />
        );
      }
      case 'uom':
        return quiet(uoms.name(row.values.stockUom));
      case 'book':
        if (!code) return null;
        return scanMode ? (
          quiet(t('k57.scan.bookOnConfirm'))
        ) : (
          <span className='tabular-nums'>{decimal(figures.book)}</span>
        );
      case 'counted':
        return (
          <div
            className='w-full'
            onFocus={() => setPinned(row.key)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node))
                setPinned((held) => (held === row.key ? '' : held));
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.ctrlKey || event.metaKey)
                return;
              event.preventDefault();
              nextUncounted(row.key);
            }}
          >
            <NumberCell
              id={id}
              value={row.values.qty ?? ''}
              onChange={(next) => patch(row.key, { qty: next })}
              unit='number'
              label={column.header}
              placeholder={t('stockScreens.count.lines.notCounted')}
              invalid={invalid('qty')}
              className='w-full min-w-0 pointer-coarse:h-11'
            />
          </div>
        );
      case 'diff': {
        if (!code) return null;
        if (scanMode) return quiet(t('k57.scan.notCalculated'));
        if (figures.counted === null)
          return quiet(t('stockScreens.count.lines.keep'));
        const qty = figures.diffQty;
        return (
          <span
            className={cn(
              'inline-flex rounded-md px-2 py-0.5 text-13 font-semibold whitespace-nowrap tabular-nums',
              qty < 0
                ? 'bg-destructive/10 text-destructive'
                : qty > 0
                  ? 'bg-tone-green-surface text-tone-green-foreground'
                  : 'bg-muted text-muted-foreground',
            )}
          >
            {qty < 0
              ? t('stockShort.count.under', { qty: decimal(-qty) })
              : qty > 0
                ? t('stockShort.count.over', { qty: decimal(qty) })
                : t('stockShort.count.same')}
          </span>
        );
      }
      case 'rate':
        return code ? (
          <span className='tabular-nums'>
            {formatAmount(
              String(
                Math.round(
                  numberOf(
                    row.values.currentValuationRate || row.values.bookRate,
                  ) * 100,
                ) / 100,
              ),
              language,
            )}
          </span>
        ) : null;
      case 'newRate':
        return code ? (
          <NumberCell
            id={id}
            value={row.values.valuationRate ?? ''}
            onChange={(next) => patch(row.key, { valuationRate: next })}
            unit='money'
            label={column.header}
            placeholder={t('stockShort.count.keepRate')}
            invalid={invalid('valuationRate')}
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        ) : null;
      case 'diffValue':
        return figures.state === 'uncounted' || !figures.diffValue ? null : (
          <b
            className={cn(
              'tabular-nums',
              figures.diffValue < 0 && 'text-destructive',
            )}
          >
            {signed(figures.diffValue, money)}
          </b>
        );
      case 'openQty':
        return (
          <NumberCell
            id={id}
            value={row.values.qty ?? ''}
            onChange={(next) => patch(row.key, { qty: next })}
            unit='number'
            label={column.header}
            invalid={invalid('qty')}
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        );
      case 'openRate':
        return code ? (
          <NumberCell
            id={id}
            value={row.values.valuationRate ?? ''}
            onChange={(next) => patch(row.key, { valuationRate: next })}
            unit='money'
            label={column.header}
            invalid={invalid('valuationRate')}
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        ) : null;
      case 'openAmount':
        return code ? (
          <b className='tabular-nums'>
            {money(
              numberOf(row.values.qty) * numberOf(row.values.valuationRate),
            )}
          </b>
        ) : null;
      case 'warehouse': {
        const field = lineField('warehouse');
        if (!opening)
          return quiet(warehouses.name(row.values.warehouse || warehouse));
        if (!field || !code) return null;
        const own = row.values.warehouse ?? '';
        return (
          <DocControl
            docType={COUNT_KEY}
            field={field}
            line='items'
            id={id}
            label={column.header}
            value={own === warehouse ? '' : own}
            onChange={(next) =>
              patch(row.key, { warehouse: next || warehouse })
            }
            head={row.values}
            refs={refs}
            clearable
            clamp={2}
            className='w-full min-w-0'
            placeholder={t('stockShort.followHead')}
          />
        );
      }
      default:
        return null;
    }
  };

  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });
  const lotColumns = [
    ...(showBatch
      ? [
          column(
            'batch',
            t(opening ? 'stockShort.lotNo' : 'stockShort.lot'),
            'text',
            SHORT_WIDTH.lot,
          ),
        ]
      : []),
    ...(showSerial
      ? [
          column(
            'serial',
            t('k57b.serialCell.header'),
            'text',
            SHORT_WIDTH.own,
          ),
        ]
      : []),
  ];
  const otherPlaces = rows.some(
    (row) => row.values.warehouse && row.values.warehouse !== warehouse,
  );
  const item = column('item', t('stockScreens.entry.lines.item'), 'name');
  const uom = column('uom', t('k57b.unitColumn'), 'text', SHORT_WIDTH.uom);
  const columns: DocLineColumn[] = opening
    ? [
        item,
        column(
          'openQty',
          t('stockScreens.count.lines.openQty'),
          'quantity',
          SHORT_WIDTH.qty,
        ),
        uom,
        ...(priced
          ? [
              column('openRate', t('stockShort.rate'), 'rate', SHORT_WIDTH.rate),
              column(
                'openAmount',
                t('stockScreens.entry.lines.amount'),
                'amount',
                SHORT_WIDTH.amount,
              ),
            ]
          : []),
        ...lotColumns,
        column(
          'warehouse',
          t('stockShort.ownWarehouse'),
          'text',
          SHORT_WIDTH.own,
        ),
      ]
    : [
        item,
        ...lotColumns.map((one) => ({ ...one, width: '128px' })),
        column(
          'book',
          t('stockScreens.count.lines.book'),
          'quantity',
          '72px',
        ),
        column(
          'counted',
          t('stockScreens.count.lines.counted'),
          'quantity',
          '88px',
        ),
        { ...uom, width: '52px' },
        column(
          'diff',
          t('stockScreens.count.lines.diff'),
          'text',
          '84px',
        ),
        ...(priced
          ? [
              column('rate', t('stockShort.rate'), 'rate', '112px'),
              column(
                'newRate',
                t('stockShort.count.newRate'),
                'rate',
                '96px',
              ),
              column(
                'diffValue',
                t('stockShort.count.value'),
                'amount',
                '84px',
              ),
            ]
          : []),
        ...(otherPlaces
          ? [
              column(
                'warehouse',
                t('stockShort.count.place'),
                'text',
                SHORT_WIDTH.own,
              ),
            ]
          : []),
      ];

  // ---- Errors -------------------------------------------------------------------------------------------------------------------
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = rows[Number(line[1])];
      return {
        field: row?.key ?? path,
        label: t('stockScreens.count.errors.row', {
          row: Number(line[1]) + 1,
          item: row ? nameOf(row) : '',
          message,
        }),
        reveal: () => {
          if (!row) return;
          setFilter('all');
          setQuery('');
          openRow.set(row.key);
        },
      };
    }
    const found = byName.get(path);
    return { field: path, label: found ? `${t(found.title)}: ${message}` : message };
  });
  const rowErrors: Record<string, string> = {};
  for (const [path, message] of Object.entries(problems)) {
    const line = /^lines\.items\.(\d+)\./u.exec(path);
    const row = line ? rows[Number(line[1])] : undefined;
    if (row) rowErrors[row.key] = message;
  }

  // ---- The left column ----------------------------------------------------------------------------------------------------------
  const warehouseField = byName.get('setWarehouse');
  const dateLabel = t(
    opening ? 'stockShort.count.startAt' : 'stockShort.count.countedAt',
  );
  const setTime = (more: Readonly<Record<string, string>>): void =>
    setValues({ ...more, setPostingTime: 'true' });
  const remarks = byName.get('remarks');
  const left = (
    <>
      <section data-short-party>
        <WarehouseRow
          tone='bg-tone-teal-surface text-tone-teal-foreground'
          icon={<Warehouse />}
          label={t(
            opening
              ? 'stockShort.count.commonWarehouse'
              : 'stockShort.count.countWarehouse',
          )}
          required={!opening}
          field='setWarehouse'
          error={problems.setWarehouse}
        >
          {warehouseField ? (
            <DocControl
              docType={COUNT_KEY}
              field={warehouseField}
              id={fieldId(idPrefix, 'setWarehouse')}
              label={t(warehouseField.title)}
              value={warehouse}
              onChange={setWarehouse}
              head={values}
              refs={refs}
              invalid={Boolean(problems.setWarehouse)}
              clearable={false}
              clamp={2}
              bare
              placeholder={t('stockShort.pickWarehouse')}
              className='w-full min-w-0'
            />
          ) : null}
        </WarehouseRow>
      </section>
      <ShortFacts>
        <ShortFact
          name='postingDate'
          label={dateLabel}
          required
          htmlFor={fieldId(idPrefix, 'postingDate')}
          error={problems.postingDate}
        >
          <DatePicker
            id={fieldId(idPrefix, 'postingDate')}
            label={dateLabel}
            value={values.postingDate ?? ''}
            onChange={(next) => setTime({ postingDate: next })}
            clearable={false}
            className='w-full min-w-0'
          />
        </ShortFact>
        <ShortFact
          name='postingTime'
          label={t('stockShort.count.time')}
          htmlFor={fieldId(idPrefix, 'postingTime')}
        >
          <TimeInput
            id={fieldId(idPrefix, 'postingTime')}
            label={t('stockShort.count.time')}
            value={(values.postingTime ?? '').slice(0, 5)}
            onChange={(next) => setTime({ postingTime: next })}
            className='w-full'
          />
        </ShortFact>
        {remarks ? (
          <ShortFact
            name='remarks'
            label={t(remarks.title)}
            htmlFor={fieldId(idPrefix, 'remarks')}
          >
            <input
              id={fieldId(idPrefix, 'remarks')}
              value={values.remarks ?? ''}
              placeholder={t('stockShort.note')}
              onChange={(event) => setValues({ remarks: event.target.value })}
            />
          </ShortFact>
        ) : null}
      </ShortFacts>
      {!opening && !barcodesOff ? (
        <ShortSwitch
          label={t('k57.scan.mode')}
          title={t('k57.scan.modeNote')}
          checked={scanMode}
          onCheckedChange={(on) =>
            setValues({ scanMode: on ? 'true' : 'false' })
          }
        />
      ) : null}
    </>
  );

  // ---- The four tiles ---------------------------------------------------------------------------------------------------------
  const tile = (
    value: CountFilter,
    label: string,
    count: number,
    note: ReactNode,
  ): ReactElement => (
    <button
      type='button'
      aria-pressed={filter === value}
      onClick={() => setFilter(value)}
      className={cn(
        'flex min-h-16 min-w-0 flex-col gap-1 rounded-xl border bg-card px-3 py-2 text-left',
        filter === value && 'border-primary bg-primary/5',
      )}
    >
      <span className='flex items-baseline justify-between gap-2'>
        <span className='text-13 font-semibold'>{label}</span>
        <b className='text-xl tabular-nums'>{count}</b>
      </span>
      {note}
    </button>
  );
  const note = (words: string): ReactElement => (
    <span className='truncate text-12 text-muted-foreground'>{words}</span>
  );
  const tiles =
    opening || scanMode ? null : (
      <div
        role='group'
        aria-label={t('stockScreens.count.filters.label')}
        data-slot='stock-count-tiles'
        className='grid shrink-0 grid-cols-2 gap-2 @min-[56rem]/doc:grid-cols-4'
      >
        {tile(
          'all',
          t('stockShort.count.all'),
          totals.total,
          <span className='flex items-center gap-2'>
            <span className='h-1.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted'>
              <span
                className='block h-full bg-primary'
                style={{
                  width: `${totals.total ? (totals.counted / totals.total) * 100 : 0}%`,
                }}
              />
            </span>
            <span className='text-12 text-muted-foreground'>
              {t('stockShort.count.counted', { count: totals.counted })}
            </span>
          </span>,
        )}
        {tile(
          'uncounted',
          t('stockShort.count.uncounted'),
          totals.uncounted,
          note(t('stockShort.count.keepBook')),
        )}
        {tile(
          'differing',
          t('stockShort.count.differing'),
          totals.differing,
          note(
            priced
              ? t('stockShort.count.overShort', {
                  over: money(totals.over.value),
                  short: money(totals.short.value),
                })
              : t('stockShort.count.diffLines', { count: totals.differing }),
          ),
        )}
        {tile('match', t('stockShort.count.match'), totals.match, null)}
      </div>
    );

  const progress = t('stockScreens.count.progress.bar', {
    counted: totals.counted,
    total: totals.total,
  });
  const currency = t('stockScreens.currency');
  const openingValue = rows.reduce(
    (sum, row) =>
      sum + numberOf(row.values.qty) * numberOf(row.values.valuationRate),
    0,
  );

  const onFetched = (chosen: string, answer: FetchAnswer): void => {
    const now = draftNow();
    const merged = mergeFetched(
      (now.lines.items ?? []).filter((row) => row.values.itemCode),
      answer.rows,
    );
    setDrafts(answer.drafts);
    commit({
      values: { ...now.values, setWarehouse: chosen },
      lines: { ...now.lines, items: merged.rows },
    });
    setFilter('all');
    setFetching(false);
  };

  return (
    <ShortForm
      className='short-stock-count'
      strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
      left={left}
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field, first.reveal);
            }}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send}
            sendInline
            busy={bar.busy}
            primary={{
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      <ShortToolbar
        title={t(
          opening
            ? 'stockShort.count.linesOpening'
            : 'stockShort.count.linesCount',
        )}
        count={t('shortForms.frame.items', {
          count: rows.filter((row) => row.values.itemCode).length,
        })}
      >
        {opening ? (
          <Button
            type='button'
            variant='secondary'
            className='pointer-coarse:h-11'
            onClick={() => setPasting('')}
          >
            <ClipboardPaste data-icon='inline-start' />
            {t('stockShort.paste.button')}
          </Button>
        ) : (
          <>
            <div className='min-w-0 flex-1 basis-64 [&_input]:h-11'>
              {hasScan ? (
                <ScanInput
                  rows={rows.filter((row) => row.values.itemCode)}
                  onRows={(next) => {
                    setRows(next);
                    // A line the scan added has no book figure yet.
                    if (scanMode) return;
                    for (const row of next)
                      if (!rows.some((held) => held.key === row.key))
                        void loadBook(
                          row.key,
                          row.values.itemCode ?? '',
                          row.values.warehouse || warehouse,
                          row.values.batchNo ?? '',
                        ).then(() => undefined);
                  }}
                  inStockUnit
                  hint={t('stockShort.count.scanHint')}
                  onType={onType}
                  hideWarehouse
                  fields={{
                    item: 'itemCode',
                    qty: 'qty',
                    uom: 'stockUom',
                    stockUom: 'stockUom',
                    warehouse: 'warehouse',
                    batch: 'batchNo',
                    barcode: 'barcode',
                    scanned: 'hasItemScanned',
                  }}
                  warehouse={
                    warehouse
                      ? { id: warehouse, name: warehouses.name(warehouse) }
                      : undefined
                  }
                  onWarehouse={setWarehouse}
                  newLine={(match): Record<string, string> =>
                    match.itemName ? { itemName: match.itemName } : {}
                  }
                  // Counting by hand: a scan only goes to the line, the number is typed.
                  apply={
                    scanMode
                      ? undefined
                      : (held, match) => {
                          const found = held.find(
                            (row) =>
                              row.values.itemCode === match.itemCode &&
                              (!match.batchNo ||
                                row.values.batchNo === match.batchNo),
                          );
                          const key = found?.key ?? newKey(held.length);
                          const next = found
                            ? held
                            : [
                                ...held,
                                {
                                  key,
                                  values: {
                                    itemCode: match.itemCode ?? '',
                                    itemName: match.itemName ?? '',
                                    warehouse,
                                    stockUom: match.stockUom ?? '',
                                    batchNo: match.batchNo ?? '',
                                    barcode: match.barcode ?? '',
                                  },
                                },
                              ];
                          const at = next.findIndex((row) => row.key === key);
                          setFilter('all');
                          setPinned(key);
                          focusCounted(
                            fieldId(idPrefix, `items-${at}-counted`),
                          );
                          return {
                            rows: next,
                            line: at + 1,
                            qty: numberOf(next[at].values.qty),
                            added: !found,
                            text: t('stockShort.count.jumped', {
                              line: at + 1,
                              name: match.itemName ?? '',
                            }),
                          };
                        }
                  }
                />
              ) : (
                <div className='relative'>
                  <Search
                    aria-hidden
                    className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
                  />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t('stockScreens.count.filters.search')}
                    aria-label={t('stockScreens.count.filters.search')}
                    className='pl-9'
                  />
                </div>
              )}
            </div>
            {scanMode ? null : (
              <Button
                type='button'
                variant='secondary'
                className='pointer-coarse:h-11'
                onClick={() => setFetching(true)}
              >
                <ClipboardList data-icon='inline-start' />
                {t('stockScreens.count.fetch.button')}
              </Button>
            )}
          </>
        )}
      </ShortToolbar>
      <ShortNotices
        items={[
          others.length > 0 && {
            key: 'drafts',
            tone: 'warn',
            slot: 'stock-count-drafts',
            title: t('stockScreens.count.drafts.title', {
              count: others.length,
              warehouse: warehouses.name(warehouse),
            }),
            text: t('stockScreens.count.drafts.text', {
              numbers: others
                .map((one) => one.number ?? '')
                .filter(Boolean)
                .slice(0, 2)
                .join(' / '),
            }),
            actions: (
              <Button
                type='button'
                variant='secondary'
                size='sm'
                className='pointer-coarse:h-11'
                nativeButton={false}
                render={<Link to={DRAFT_ENTRIES_PATH} />}
              >
                {t('stockScreens.count.drafts.open', { count: others.length })}
              </Button>
            ),
          },
        ]}
      />
      {tiles}
      <div
        data-slot='stock-count-lines'
        className='contents'
        onPaste={(event) => {
          if (!opening) return;
          const text = event.clipboardData.getData('text/plain');
          if (!text.includes('\t')) return;
          event.preventDefault();
          setPasting(text);
        }}
      >
        <ShortTable>
          <DocLines<LineDraft & { readonly id: string }>
            mode='edit'
            short
            tableId={opening ? 'stock.openingLines' : 'stock.countLines'}
            rows={shown.map((row) => ({ ...row, id: row.key }))}
            columns={columns}
            // A phone's line says book, counted and difference at once, each under its own name (mau xem-kiem-ke).
            shortCardColumns={
              opening ? ['counted', 'rate'] : ['book', 'counted', 'diff']
            }
            shortCardLabels
            renderCell={renderCell}
            enterFlow={
              opening
                ? {
                    item: 'item',
                    stops: ['openQty', 'openRate'],
                    picked: (row) => row.values.itemCode ?? '',
                  }
                : undefined
            }
            cellDeps={[
              t,
              language,
              refs,
              problems,
              warehouse,
              scanMode,
              rows,
              uoms.rows,
              warehouses.rows,
              catalog.rows,
              batchItems,
              serialItems,
            ]}
            addLabel={t('stockScreens.count.lines.addRow')}
            onAdd={addRow}
            onRemove={(row) =>
              setRows(rows.filter((one) => one.key !== row.id))
            }
            rowErrors={rowErrors}
            openControl={openRow}
            rowLabel={(row) => nameOf(row)}
            rowTitle={(row) => nameOf(row)}
          />
        </ShortTable>
      </div>
      <ShortTotals
        cells={[
          !opening && priced
            ? { key: 'counted', label: t('stockShort.count.progress'), value: `${totals.counted} / ${totals.total}` }
            : null,
        ]}
        total={
          !priced
            ? { key: 'total', label: t('stockShort.count.progress'), value: progress }
            : opening
              ? {
                  key: 'total',
                  label: t('stockShort.count.openingTotal'),
                  value: `${money(openingValue)} ${currency}`,
                }
              : {
                  key: 'total',
                  label: t('stockShort.count.net'),
                  value: `${signed(totals.net, money)} ${currency}`,
                }
        }
      />
      {fetching ? (
        <FetchDialog
          open
          warehouse={warehouse}
          held={(fetched) =>
            fetched.filter((row) =>
              rows.some(
                (one) =>
                  one.values.itemCode === row.itemCode &&
                  one.values.warehouse === row.warehouse &&
                  (one.values.qty ?? '') !== '',
              ),
            ).length
          }
          onClose={() => setFetching(false)}
          onFetched={onFetched}
        />
      ) : null}
      {pasting !== undefined ? (
        <PasteDialog
          initial={pasting}
          warehouse={warehouse}
          itemField={lineField('itemCode')}
          onClose={() => setPasting(undefined)}
          onAdd={(added) => {
            const kept = (draftNow().lines.items ?? []).filter(
              (row) => row.values.itemCode || row.values.qty,
            );
            setRows([...kept, ...added]);
            setPasting(undefined);
          }}
        />
      ) : null}
    </ShortForm>
  );
}
