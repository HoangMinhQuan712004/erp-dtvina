import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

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
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortNotices,
  ShortParty,
  ShortTable,
  ShortToolbar,
} from '#components/short-form';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import { useLatest } from '#hooks/use-latest';

import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import { DocControl } from '../../../pages/accounting/payments/doc-control.js';
import {
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { fieldId } from '../../../pages/catalogs/noun.js';
import { QUOTATION_PATH } from '../../../pages/sales/selling/config.js';
import { useCatalogRows } from '../../../pages/stock/catalog-rows.js';
import { useViewText } from '../../../pages/stock/view-parts.js';
import { numberOf } from '../goods/model.js';
import { contractColumns } from './columns.js';
import { CONTRACT_KEY, figuresOf, type ContractFigures } from './model.js';
import { ContractTotals } from './totals.js';

/** The facts under the customer, in this order. */
const FACTS = [
  'title',
  'signDate',
  'startDate',
  'endDate',
  'depositPercent',
  'buyerRep',
  'sellerRep',
  'deliveryAddress',
  'terms',
] as const;

export interface ContractFormProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  /** What the server refused and no cell shows. */
  readonly notices: readonly string[];
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  /** Chooses the quotation of a new contract; a saved one names it. */
  readonly quotationControl?: ReactNode;
  readonly quotationNumber?: string;
  /** The name of the customer, when the quotation gives it. */
  readonly customerName?: string;
  /** The figures of the quotation; lines typed by hand are counted here. */
  readonly figures?: ContractFigures;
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

/** A contract being written. The lines of a quotation are read: to change one, change the quotation. */
export function ContractForm({
  description,
  draft,
  onChange,
  problems,
  notices,
  refs,
  idPrefix,
  quotationControl,
  quotationNumber,
  customerName,
  figures,
  bar,
}: ContractFormProps): ReactElement {
  const { t, i18n } = useTranslation();
  const text = useViewText();
  const values = draft.values;
  const rows = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const draftNow = useLatest(draft);
  const openRow = useOpenRowControl();
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const customers = useCatalogRows('customer');
  const quoted = Boolean(values.quotation);
  const word = (key: string, more?: Record<string, unknown>): string =>
    t(`dtvContract.form.${key}`, more);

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
    const vatPercent = held.at(-1)?.values.vatPercent ?? '';
    setRows([
      ...held,
      {
        key: `new-${Date.now()}-${held.length}`,
        values: vatPercent ? { vatPercent } : {},
      },
    ]);
  };
  useTrailingBlank(
    !quoted,
    rows.length ? (rows[rows.length - 1].values.itemId ?? '') : undefined,
    rows.length,
    addRow,
  );

  const itemName = (row: LineDraft): string =>
    textOf(refs?.item?.[row.values.itemId ?? '']?.name) ||
    items.name(row.values.itemId);
  // A line with no unit of its own takes the stock unit of its item.
  const uomName = (row: LineDraft): string => {
    const own =
      row.values.uom || textOf(items.byId.get(row.values.itemId ?? '')?.uom);
    return textOf(refs?.uom?.[own]?.name) || uoms.name(own);
  };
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
      readonly placeholder?: string;
    },
  ): ReactNode =>
    field ? (
      <DocControl
        docType={CONTRACT_KEY}
        field={field}
        {...(more.line ? { line: 'items' } : {})}
        id={more.id}
        label={more.label}
        value={more.value}
        onChange={more.onChange}
        head={values}
        refs={refs}
        invalid={more.invalid}
        clearable={!field.required}
        clamp={2}
        bare
        oneLine
        percent={field.name === 'depositPercent'}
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
    const picked = Boolean(row.values.itemId);
    const number = (name: string, unit: 'number' | 'money'): ReactNode =>
      quoted ? (
        <span className='tabular-nums'>
          {unit === 'money'
            ? text.money(row.values[name])
            : text.qty(row.values[name])}
        </span>
      ) : (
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
      case 'itemId':
        return (
          <ShortItem itemCode={row.values.itemId ?? ''} title={itemName(row)}>
            {quoted ? (
              <span data-short-item-name>{itemName(row)}</span>
            ) : (
              control(lineFields.get('itemId'), {
                id,
                line: true,
                label: column.header,
                value: row.values.itemId ?? '',
                // The unit follows the item.
                onChange: (next) => patch(row.key, { itemId: next, uom: '' }),
                invalid: Boolean(errorOf(index, 'itemId')),
                placeholder: word('pickItem'),
              })
            )}
          </ShortItem>
        );
      case 'qty':
        return number('qty', 'number');
      case 'uom':
        return picked ? <span>{uomName(row)}</span> : null;
      case 'rate':
        return picked ? number('rate', 'money') : null;
      case 'vatPercent':
        return picked ? number('vatPercent', 'number') : null;
      case 'amount':
        return picked ? (
          <b className='tabular-nums'>
            {text.money(numberOf(row.values.qty) * numberOf(row.values.rate))}
          </b>
        ) : null;
      default:
        return null;
    }
  };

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

  const customer = values.customerId ?? '';
  const customerLabel = t('dtvContract.fields.customerId');
  const nameOfCustomer =
    textOf(refs?.customer?.[customer]?.name) ||
    customerName ||
    customers.name(customer);
  const count = new Set(
    rows.flatMap((row) => (row.values.itemId ? [row.values.itemId] : [])),
  ).size;

  const left = (
    <>
      <ShortParty
        field='customerId'
        label={customerLabel}
        required
        id={customer}
        name={nameOfCustomer}
        error={problems.customerId}
        control={
          quoted
            ? undefined
            : control(byName.get('customerId'), {
                id: fieldId(idPrefix, 'customerId'),
                label: customerLabel,
                value: customer,
                onChange: (next) => set('customerId', next),
                invalid: Boolean(problems.customerId),
                placeholder: word('pickCustomer'),
              })
        }
      />
      <ShortFacts>
        {quotationControl || quoted ? (
          <ShortFact name='quotation' label={t('dtvContract.fields.quotation')}>
            {quotationControl ?? (
              <Link
                to={`${QUOTATION_PATH}/${encodeURIComponent(values.quotation)}`}
                className='font-medium text-primary tabular-nums hover:underline'
              >
                {quotationNumber || word('openQuotation')}
              </Link>
            )}
          </ShortFact>
        ) : null}
        {FACTS.map((name) => {
          const field = byName.get(name);
          if (!field) return null;
          const label = t(field.title);
          return (
            <ShortFact
              key={name}
              name={name}
              label={label}
              required={field.required}
              htmlFor={fieldId(idPrefix, name)}
              error={problems[name]}
            >
              {control(field, {
                id: fieldId(idPrefix, name),
                label,
                value: values[name] ?? '',
                onChange: (next) => set(name, next),
                invalid: Boolean(problems[name]),
              })}
            </ShortFact>
          );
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
        title={t('dtvContract.lines.items')}
        count={t('shortForms.frame.items', { count })}
      />
      <ShortNotices
        items={notices.map((said) => ({
          key: said,
          tone: 'danger' as const,
          slot: 'contract-refused',
          title: said,
        }))}
      />
      <ShortTable>
        <DocLines<LineDraft & { readonly id: string }>
          mode='edit'
          short
          tableId='dtv.contractLines'
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={contractColumns(t, priced)}
          renderCell={renderCell}
          cellDeps={[
            t,
            i18n.language,
            refs,
            problems,
            items.rows,
            uoms.rows,
            quoted,
          ]}
          enterFlow={
            quoted
              ? undefined
              : {
                  item: 'itemId',
                  stops: priced ? ['qty', 'rate'] : ['qty'],
                  picked: (row) => row.values.itemId ?? '',
                }
          }
          addLabel={quoted ? undefined : word('addLine')}
          onAdd={quoted ? undefined : addRow}
          onRemove={
            quoted
              ? undefined
              : (row) => setRows(rows.filter((one) => one.key !== row.id))
          }
          openControl={openRow}
          rowLabel={(_row, index) => word('rowLabel', { number: index + 1 })}
          rowTitle={(row) => itemName(row)}
        />
      </ShortTable>
      {priced ? (
        <ContractTotals
          figures={quoted && figures ? figures : figuresOf(rows)}
        />
      ) : null}
    </ShortForm>
  );
}
