import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { DocControl } from './doc-control.js';
import { overAllocated } from './allocation.js';
import { readValue } from './read-value.js';
import {
  DocField,
  DocLines,
  type DocLineColumn,
} from '#components/document-form';
import type { CatalogRefs, DescribedField } from '#components/document-list';

import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { amountOf, plain } from './calc.js';
import { fieldId } from '../../catalogs/noun.js';
import { REFERENCE_RULES } from './kinds.js';
import { holds } from '../../catalogs/conditions.js';

/**
 * The allocation table of a payment: which documents the money pays and how much of each (docs/design/accounting-ui.md,
 * "Làm lại 2", 3.2). One table for the form and the view; the only cell typed in is "Phân bổ", the others are what the
 * document said when the entry was made. Under "Còn nợ" the figure the document owes *now* appears beside the figure it
 * owed when the entry was made, and only while the two differ, so nothing is shown twice.
 */

const key = (row: LineDraft): string => row.key;

export interface ReferencesTableProps {
  readonly rows: readonly LineDraft[];
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  readonly fields: readonly DescribedField[];
  readonly head: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  /** The number each row's document goes by, by id. */
  readonly numbers: Readonly<Record<string, string>>;
  /** What each document owes now, by id; a document missing from it is not known to differ. */
  readonly current: ReadonlyMap<string, number>;
  /** Problems by field path (`lines.references.0.allocatedAmount`). */
  readonly problems: Readonly<Record<string, string>>;
  readonly language: string;
  readonly idPrefix: string;
  readonly openRowId?: string | null;
  readonly onOpenRowChange?: (id: string | null) => void;
}

export function ReferencesTable({
  rows,
  onChange,
  fields,
  head,
  refs,
  numbers,
  current,
  problems,
  language,
  idPrefix,
  openRowId,
  onOpenRowChange,
}: ReferencesTableProps): ReactElement {
  const { t } = useTranslation();
  const editing = Boolean(onChange);
  const fieldOf = (name: string) => fields.find((item) => item.name === name);
  const money = (value: string | number): string =>
    formatAmount(
      typeof value === 'number' ? plain(value) : value || '0',
      language,
    );
  const dateOf = (value: string | undefined): string => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  };
  const [ownOpen, setOwnOpen] = useState<string | null>(null);
  const open = openRowId !== undefined ? openRowId : ownOpen;

  const columns = useMemo<readonly DocLineColumn[]>(
    () => [
      {
        key: 'referenceDoctype',
        header: t('accountingPayment.columns.kind'),
        role: 'text',
        width: '5.5rem',
        cardHidden: true,
      },
      {
        key: 'documentNumber',
        header: t('accountingPayment.columns.document'),
        role: 'name',
        width: 'minmax(8rem,1fr)',
      },
      {
        key: 'dueDate',
        header: t('accountingPayment.columns.due'),
        role: 'text',
        width: '6.75rem',
        cardHidden: true,
      },
      {
        key: 'totalAmount',
        header: t('accountingPayment.columns.total'),
        role: 'amount',
        width: 'minmax(6.5rem,max-content)',
        cardHidden: true,
      },
      {
        key: 'outstandingAmount',
        header: t('accountingPayment.columns.outstandingAtEntry'),
        role: 'amount',
        width: 'minmax(7rem,max-content)',
        cardHidden: true,
      },
      {
        key: 'allocatedAmount',
        header: t('accountingPayment.columns.allocated'),
        role: 'rate',
        width: editing ? '9.5rem' : 'minmax(7rem,max-content)',
      },
    ],
    [t, editing],
  );

  const update = (row: LineDraft, name: string, value: string): void => {
    onChange?.(
      rows.map((item) =>
        key(item) === key(row)
          ? { ...item, values: { ...item.values, [name]: value } }
          : item,
      ),
    );
  };

  const rowErrors: Record<string, string> = {};
  rows.forEach((row, index) => {
    const prefix = `lines.references.${index}.`;
    const text = Object.entries(problems)
      .filter(([path]) => path.startsWith(prefix))
      .map(([, message]) => message)
      .join(' ');
    const over = editing ? overAllocated(row) : undefined;
    const own =
      text ||
      (over !== undefined
        ? t('accountingPayment.references.over', { amount: money(over) })
        : '');
    if (own) rowErrors[key(row)] = own;
  });

  const owedNow = (row: LineDraft): number | undefined => {
    const now = current.get(row.values.referenceName ?? '');
    return now !== undefined &&
      Math.abs(now - amountOf(row.values.outstandingAmount)) >= 0.5
      ? now
      : undefined;
  };

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
    layout: 'table' | 'card',
  ) => {
    const values = row.values;
    const number = numbers[values.referenceName ?? ''] || '…';
    if (column.key === 'referenceDoctype')
      return (
        <span className='text-[13px] leading-4'>
          {t(`accountingPayment.unreconcile.types.${values.referenceDoctype}`, {
            defaultValue: values.referenceDoctype ?? '',
          })}
        </span>
      );
    if (column.key === 'documentNumber') {
      const due = dateOf(values.dueDate);
      const now = owedNow(row);
      return (
        <span className='grid min-w-0 gap-0.5'>
          <b className='font-semibold tabular-nums'>{number}</b>
          {layout === 'card' ? (
            <span className='text-xs font-normal text-muted-foreground'>
              {due
                ? t('accountingPayment.references.dueLine', { date: due })
                : ''}
              {due ? ', ' : ''}
              {t('accountingPayment.references.owedLine', {
                amount: money(values.outstandingAmount ?? ''),
              })}
              {now !== undefined
                ? ` ${t('accountingPayment.references.nowLine', { amount: money(now) })}`
                : ''}
            </span>
          ) : null}
        </span>
      );
    }
    if (column.key === 'dueDate')
      return <span className='tabular-nums'>{dateOf(values.dueDate)}</span>;
    if (column.key === 'totalAmount')
      return (
        <span className='font-normal tabular-nums'>
          {money(values.totalAmount ?? '')}
        </span>
      );
    if (column.key === 'outstandingAmount') {
      const now = owedNow(row);
      return (
        <span className='grid justify-items-end gap-0.5 font-normal'>
          <span className='tabular-nums'>
            {money(values.outstandingAmount ?? '')}
          </span>
          {now !== undefined ? (
            <span
              data-slot='owed-now'
              className='text-xs whitespace-nowrap text-tone-amber-foreground'
            >
              {t('accountingPayment.references.now', { amount: money(now) })}
            </span>
          ) : null}
        </span>
      );
    }
    const field = fieldOf('allocatedAmount');
    if (!editing || !field)
      return (
        <span className='font-semibold tabular-nums'>
          {money(values.allocatedAmount ?? '')}
        </span>
      );
    const invalid = Boolean(rowErrors[key(row)]);
    return (
      <div data-part='allocatedAmount' className='w-full min-w-0'>
        <DocControl
          field={field}
          line='references'
          id={fieldId(idPrefix, `references-${index}-allocatedAmount`)}
          label={`${column.header} ${number}`}
          value={values.allocatedAmount ?? ''}
          onChange={(next) => update(row, 'allocatedAmount', next)}
          head={head}
          money
          invalid={invalid}
        />
      </div>
    );
  };

  const expansion = (row: LineDraft, index: number) => {
    const values = row.values;
    const shown: ReactElement[] = [];
    const read = (name: string, money_ = false) => {
      const value = values[name];
      if (!value || (money_ && amountOf(value) === 0)) return;
      const field = fieldOf(name);
      shown.push(
        <DocField key={name} label={t(field?.title ?? name)}>
          <p className='min-h-8 text-sm leading-8 tabular-nums'>
            {money_ ? money(value) : readValue(field, value, refs, t) || value}
          </p>
        </DocField>,
      );
    };
    read('billNo');
    read('account');
    read('paymentTermOutstanding', true);
    read('paymentTermDiscount', true);
    const term = fieldOf('paymentTerm');
    const locked = holds(REFERENCE_RULES.readOnly?.paymentTerm, { values });
    return (
      <>
        {term && editing && !locked ? (
          <DocField
            key='paymentTerm'
            label={t(term.title)}
            htmlFor={fieldId(idPrefix, `references-${index}-paymentTerm`)}
          >
            <DocControl
              field={term}
              line='references'
              id={fieldId(idPrefix, `references-${index}-paymentTerm`)}
              label={t(term.title)}
              value={values.paymentTerm ?? ''}
              onChange={(next) => update(row, 'paymentTerm', next)}
              head={head}
              refs={refs}
            />
          </DocField>
        ) : (
          read('paymentTerm')
        )}
        {shown}
      </>
    );
  };

  return (
    <DocLines<LineDraft & { readonly id: string }>
      mode={editing ? 'edit' : 'view'}
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      renderCell={(row, column, index, layout) =>
        renderCell(row, column, index, layout)
      }
      renderExpansion={(row, index) => expansion(row, index)}
      onRemove={
        editing
          ? (row) => onChange?.(rows.filter((item) => key(item) !== row.id))
          : undefined
      }
      rowErrors={rowErrors}
      openRowId={open}
      onOpenRowChange={(id) => {
        setOwnOpen(id);
        onOpenRowChange?.(id);
      }}
      rowLabel={(row) => numbers[row.values.referenceName ?? ''] || row.key}
    />
  );
}
