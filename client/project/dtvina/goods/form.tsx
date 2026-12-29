import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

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
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  SHORT_WIDTH,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortNotices,
  ShortParty,
  ShortStock,
  ShortTable,
  ShortToolbar,
  ShortTotals,
} from '#components/short-form';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import { useLatest } from '#hooks/use-latest';

import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import { DocControl } from '../../../pages/accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { fieldId } from '../../../pages/catalogs/noun.js';
import { useCatalogRows } from '../../../pages/stock/catalog-rows.js';
import type { SlipKind } from './kinds.js';
import { estimateOf, numberOf } from './model.js';
import { useLineFacts } from './use-line-facts.js';

/**
 * Phiếu nhập kho and Phiếu xuất kho being written, in the frame every short form uses (`.agents/rules/short-form.md`): who, which
 * order, which warehouse and the day at the left, the goods at the right. Lines of an order take its price and VAT as they are;
 * what is typed is only how much moved.
 */
export interface SlipFormProps {
  readonly kind: SlipKind;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  /** The order the goods are of, by the number a person reads. */
  readonly orderNumber?: string;
  /** The name of who the slip is with, when an order gives it. */
  readonly partyName?: string;
  /** What the server refused and no cell shows. */
  readonly notices?: readonly string[];
  /** The total the server counted for the saved draft; null once something was typed. */
  readonly counted?: number | null;
  readonly bar: {
    readonly onSave: () => void;
    readonly onDiscard: () => void;
    readonly busy: boolean;
    /** The page itself saves on Ctrl+S. */
    readonly pageSaves?: boolean;
    readonly send?: {
      readonly label: ReactNode;
      readonly onSelect: () => void;
    };
  };
}

export function SlipForm({
  kind,
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  orderNumber,
  partyName,
  notices = [],
  counted,
  bar,
}: SlipFormProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const values = draft.values;
  const rows = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const draftNow = useLatest(draft);
  const openRow = useOpenRowControl();
  const items = useCatalogRows('item');
  const parties = useCatalogRows(kind.partyCatalog);
  const facts = useLineFacts(kind, rows, values.warehouseId ?? '');
  const orderId = values[kind.orderId] ?? '';
  const ofOrder = Boolean(orderId);
  const word = (key: string, more?: Record<string, unknown>): string =>
    t(`dtvGoods.form.${key}`, more);

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () =>
      new Map(
        (
          description.lines.find((line) => line.key === 'items')?.fields ?? []
        ).map((field) => [field.name, field]),
      ),
    [description],
  );
  // Who may not see the price gets a description without it: no column and no total.
  const priced = lineFields.has('rate');
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), language);
  const qtyText = (value: number): string =>
    new Intl.NumberFormat(language, { maximumFractionDigits: 6 }).format(value);

  const set = (name: string, value: string): void => {
    const now = draftNow();
    onChange({ ...now, values: { ...now.values, [name]: value } });
  };
  const setRows = (next: readonly LineDraft[]): void => {
    const now = draftNow();
    onChange({ ...now, lines: { ...now.lines, items: next } });
  };
  const patch = (key: string, change: Readonly<Record<string, string>>): void =>
    setRows(
      (draftNow().lines.items ?? []).map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, ...change } }
          : row,
      ),
    );
  const addRow = (): void => {
    const held = draftNow().lines.items ?? [];
    setRows([...held, { key: `new-${Date.now()}-${held.length}`, values: {} }]);
  };
  useTrailingBlank(
    !ofOrder,
    rows.length ? (rows[rows.length - 1].values.itemId ?? '') : undefined,
    rows.length,
    addRow,
  );

  const itemName = (row: LineDraft): string =>
    textOf(refs?.item?.[row.values.itemId ?? '']?.name) ||
    items.name(row.values.itemId);
  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];

  const control = (
    field: DescribedField | undefined,
    more: {
      readonly id: string;
      readonly label: string;
      readonly value: string;
      readonly onChange: (value: string) => void;
      readonly invalid?: boolean;
      readonly line?: boolean;
      readonly clearable?: boolean;
      readonly bare?: boolean;
      readonly placeholder?: string;
    },
  ): ReactNode =>
    field ? (
      <DocControl
        docType={kind.key}
        field={field}
        {...(more.line ? { line: 'items' } : {})}
        id={more.id}
        label={more.label}
        value={more.value}
        onChange={more.onChange}
        head={values}
        refs={refs}
        invalid={more.invalid}
        clearable={more.clearable ?? false}
        clamp={2}
        bare={more.bare}
        placeholder={more.placeholder}
        className='w-full min-w-0'
      />
    ) : null;

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    const fact = facts.get(row.key);
    const picked = Boolean(row.values.itemId);
    const number = (name: string, unit: 'number' | 'money'): ReactNode => (
      <NumberCell
        id={id}
        value={row.values[name] ?? ''}
        onChange={(next) => patch(row.key, { [name]: next })}
        unit={unit}
        label={column.header}
        invalid={Boolean(errorOf(index, name))}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    );
    switch (column.key) {
      case 'item':
        return (
          <ShortItem itemCode={row.values.itemId ?? ''} title={itemName(row)}>
            {row.values[kind.orderLineId] ? (
              <span data-short-item-name>{itemName(row)}</span>
            ) : (
              control(lineFields.get('itemId'), {
                id,
                line: true,
                bare: true,
                label: column.header,
                value: row.values.itemId ?? '',
                onChange: (next) => patch(row.key, { itemId: next }),
                invalid: Boolean(errorOf(index, 'itemId')),
                placeholder: word('pickItem'),
              })
            )}
          </ShortItem>
        );
      case 'left':
        return fact?.left == null ? null : (
          <span className='tabular-nums'>{qtyText(fact.left)}</span>
        );
      case 'qty':
        return number('qty', 'number');
      case 'uom':
        return <span>{fact?.uom ?? ''}</span>;
      case 'stock': {
        if (!picked || fact?.onHand == null) return null;
        const qty = numberOf(row.values.qty);
        return (
          <ShortStock
            onHand={fact.onHand}
            qty={qty}
            short={Math.max(0, qty - fact.onHand)}
          />
        );
      }
      case 'rate':
        if (!picked) return null;
        return row.values[kind.orderLineId] ? (
          <span className='tabular-nums'>
            {money(numberOf(row.values.rate))}
          </span>
        ) : (
          number('rate', 'money')
        );
      case 'vatPercent':
        if (!picked) return null;
        return row.values[kind.orderLineId] ? (
          <span className='tabular-nums'>
            {row.values.vatPercent
              ? `${qtyText(numberOf(row.values.vatPercent))}%`
              : ''}
          </span>
        ) : (
          number('vatPercent', 'number')
        );
      case 'amount':
        return picked ? (
          <b className='tabular-nums'>
            {money(numberOf(row.values.qty) * numberOf(row.values.rate))}
          </b>
        ) : null;
      case 'warehouse':
        return picked
          ? control(lineFields.get('warehouseId'), {
              id,
              line: true,
              label: column.header,
              // A line in the slip's own warehouse follows it.
              value:
                row.values.warehouseId === values.warehouseId
                  ? ''
                  : (row.values.warehouseId ?? ''),
              onChange: (next) => patch(row.key, { warehouseId: next }),
              invalid: Boolean(errorOf(index, 'warehouseId')),
              clearable: true,
              placeholder: word('followHead'),
            })
          : null;
      default:
        return null;
    }
  };

  const column = (
    key: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header: word(`columns.${key}`), role, width });
  const columns: DocLineColumn[] = [
    column('item', 'name'),
    ...(ofOrder ? [column('left', 'quantity', SHORT_WIDTH.taken)] : []),
    column('qty', 'quantity', SHORT_WIDTH.qty),
    column('uom', 'text', SHORT_WIDTH.uom),
    ...(kind.out ? [column('stock', 'text', SHORT_WIDTH.stockAfter)] : []),
    ...(priced
      ? [
          column('rate', 'rate', SHORT_WIDTH.rate),
          column('vatPercent', 'quantity', SHORT_WIDTH.discount),
          column('amount', 'amount', SHORT_WIDTH.amount),
        ]
      : []),
    column('warehouse', 'text', SHORT_WIDTH.own),
  ];

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    if (!line) {
      const field = byName.get(path);
      return {
        field: path,
        label: field ? `${t(field.title)}: ${message}` : message,
      };
    }
    const field = lineFields.get(line[2]);
    return {
      field: rows[Number(line[1])]?.key ?? path,
      label: word('lineError', {
        row: Number(line[1]) + 1,
        field: field ? t(field.title) : '',
        message,
      }),
    };
  });

  const partyId = values[kind.party] ?? '';
  const nameOfParty =
    textOf(refs?.[kind.partyCatalog]?.[partyId]?.name) ||
    partyName ||
    parties.name(partyId);
  const partyLabel = t(byName.get(kind.party)?.title ?? '');
  const warehouseLabel = t(byName.get('warehouseId')?.title ?? '');
  const estimate = estimateOf(rows);
  const picked = rows.filter((row) => row.values.itemId);

  const left = (
    <>
      <ShortParty
        field={kind.party}
        label={partyLabel}
        required={kind.out}
        id={partyId}
        name={nameOfParty}
        error={problems[kind.party]}
        control={
          ofOrder
            ? undefined
            : control(byName.get(kind.party), {
                id: fieldId(idPrefix, kind.party),
                label: partyLabel,
                value: partyId,
                onChange: (next) => set(kind.party, next),
                invalid: Boolean(problems[kind.party]),
                clearable: !kind.out,
                bare: true,
                placeholder: word(kind.out ? 'pickCustomer' : 'noSupplier'),
              })
        }
      />
      <ShortFacts>
        {ofOrder ? (
          <ShortFact
            name={kind.orderId}
            label={t(byName.get(kind.orderId)?.title ?? '')}
          >
            <Link
              to={`${kind.orderPath}/${encodeURIComponent(orderId)}`}
              className='font-medium text-primary tabular-nums hover:underline'
            >
              {orderNumber || word('openOrder')}
            </Link>
          </ShortFact>
        ) : null}
        <ShortFact
          name='warehouseId'
          label={warehouseLabel}
          required
          htmlFor={fieldId(idPrefix, 'warehouseId')}
          error={problems.warehouseId}
        >
          {control(byName.get('warehouseId'), {
            id: fieldId(idPrefix, 'warehouseId'),
            label: warehouseLabel,
            value: values.warehouseId ?? '',
            onChange: (next) => {
              const now = draftNow();
              const before = now.values.warehouseId;
              onChange({
                ...now,
                values: { ...now.values, warehouseId: next },
                lines: {
                  ...now.lines,
                  // The lines that followed the slip's warehouse follow it still.
                  items: (now.lines.items ?? []).map((row) =>
                    row.values.warehouseId === before
                      ? { ...row, values: { ...row.values, warehouseId: next } }
                      : row,
                  ),
                },
              });
            },
            invalid: Boolean(problems.warehouseId),
            bare: true,
            placeholder: word('pickWarehouse'),
          })}
        </ShortFact>
        <ShortFact
          name='postingDate'
          label={t(byName.get('postingDate')?.title ?? '')}
          required
          htmlFor={fieldId(idPrefix, 'postingDate')}
          error={problems.postingDate}
        >
          <DatePicker
            id={fieldId(idPrefix, 'postingDate')}
            label={t(byName.get('postingDate')?.title ?? '')}
            value={values.postingDate ?? ''}
            onChange={(next) => set('postingDate', next)}
            clearable={false}
            className='w-full min-w-0'
          />
        </ShortFact>
        {(['address', 'remarks'] as const).map((name) => {
          const field = byName.get(name);
          return field ? (
            <ShortFact
              key={name}
              name={name}
              label={t(field.title)}
              htmlFor={fieldId(idPrefix, name)}
              error={problems[name]}
            >
              <input
                id={fieldId(idPrefix, name)}
                value={values[name] ?? ''}
                placeholder={word(`empty.${name}`)}
                onChange={(event) => set(name, event.target.value)}
              />
            </ShortFact>
          ) : null;
        })}
      </ShortFacts>
    </>
  );

  return (
    <ShortForm
      strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
      left={left}
      bar={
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
            label: word('saveDraft'),
            shortcut: 'Ctrl S',
            onSelect: bar.onSave,
          }}
        />
      }
    >
      <ShortToolbar
        title={t(`dtvGoods.${kind.key}.lines.items`)}
        count={t('shortForms.frame.items', {
          count: new Set(picked.map((row) => row.values.itemId)).size,
        })}
      />
      <ShortNotices
        items={notices.map((text) => ({
          key: text,
          tone: 'danger' as const,
          slot: 'slip-refused',
          title: text,
        }))}
      />
      <ShortTable>
        <DocLines<LineDraft & { readonly id: string }>
          mode='edit'
          short
          tableId={`dtv.${kind.words}Lines`}
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={renderCell}
          cellDeps={[
            t,
            language,
            refs,
            facts,
            problems,
            items.rows,
            values.warehouseId,
          ]}
          enterFlow={
            ofOrder
              ? undefined
              : {
                  item: 'item',
                  stops: priced ? ['qty', 'rate'] : ['qty'],
                  picked: (row) => row.values.itemId ?? '',
                }
          }
          addLabel={ofOrder ? undefined : word('addLine')}
          onAdd={ofOrder ? undefined : addRow}
          onRemove={(row) => setRows(rows.filter((one) => one.key !== row.id))}
          openControl={openRow}
          rowLabel={(_row, index) => word('rowLabel', { number: index + 1 })}
          rowTitle={(row) => itemName(row)}
        />
      </ShortTable>
      {priced ? (
        <ShortTotals
          cells={[
            {
              key: 'goods',
              label: word('goods'),
              value: money(estimate.goods),
            },
            { key: 'vat', label: word('vat'), value: money(estimate.vat) },
          ]}
          total={{
            key: 'total',
            label: word(counted == null ? 'estimate' : 'total'),
            value: `${money(counted ?? estimate.goods + estimate.vat)} ${t('stockScreens.currency')}`,
          }}
        />
      ) : null}
    </ShortForm>
  );
}
