import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import { DocControl } from './doc-control.js';
import { overAllocated } from './allocation.js';
import { readValue } from './read-value.js';
import {
  DocField,
  DocLines,
  useOpenRowControl,
  type OpenRowControl,
  type DocDetail,
  type DocLineColumn,
} from '#components/document-form';
import { documentKindKey } from '#components/accounting-document/kind-label';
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
  /** The ids of the documents that are returns: they are named as returns, never as the plain invoice. */
  readonly returns?: ReadonlySet<string>;
  /** Problems by field path (`lines.references.0.allocatedAmount`). */
  readonly problems: Readonly<Record<string, string>>;
  readonly language: string;
  readonly idPrefix: string;
  /** Which line's panel is open, held by the page so an error can show a line; without it the table keeps its own. */
  readonly openControl?: OpenRowControl;
}

export function ReferencesTable({
  rows,
  onChange,
  fields,
  head,
  refs,
  numbers,
  returns,
  problems,
  language,
  idPrefix,
  openControl,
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
  const ownControl = useOpenRowControl();

  const columns = useMemo<readonly DocLineColumn[]>(
    () => [
      {
        key: 'documentNumber',
        header: t('accountingPayment.columns.document'),
        role: 'name',
        width: 'minmax(9.5rem,1fr)',
      },
      {
        key: 'dueDate',
        header: t('accountingPayment.columns.due'),
        // A date is 6.75rem wide; the `text` role would raise it to 11rem (`trackOf`) and push the allocation box under the
        // table's right edge at 1440 ("800.(" cut, the bin over it: rule 22). It reads right-aligned beside the figures.
        role: 'amount',
        width: '6.75rem',
        cardHidden: true,
      },
      {
        key: 'totalAmount',
        header: t('accountingPayment.columns.total'),
        role: 'amount',
        width: 'minmax(var(--doc-money,5rem),max-content)',
        cardHidden: true,
      },
      {
        key: 'outstandingAmount',
        header: t('accountingPayment.columns.outstandingAtEntry'),
        hint: t('accountingPayment.columns.outstandingAtEntryHint'),
        role: 'amount',
        width: 'minmax(var(--doc-money,5rem),max-content)',
        cardHidden: true,
      },
      {
        key: 'allocatedAmount',
        header: t('accountingPayment.columns.allocated'),
        role: 'rate',
        width: editing ? '9rem' : 'minmax(var(--doc-money,5rem),max-content)',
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

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
    layout: 'table' | 'card',
  ) => {
    const values = row.values;
    const known = numbers[values.referenceName ?? ''];
    // A credit note owes a negative amount: its figure is right, so its name must say why it is negative.
    const kindText = t(
      documentKindKey(
        values.referenceDoctype ?? '',
        Boolean(returns?.has(values.referenceName ?? '')) ||
          amountOf(values.outstandingAmount) < 0,
      ),
      { defaultValue: values.referenceDoctype ?? '' },
    );
    if (column.key === 'documentNumber') {
      const due = dateOf(values.dueDate);
      return (
        <span className='grid min-w-0 gap-0.5'>
          <b
            data-slot='document-number'
            className='font-semibold whitespace-nowrap tabular-nums'
          >
            {known || (
              // The number has not been read yet: a pulse of the right size, never an ellipsis.
              <span
                aria-hidden
                className='inline-block h-4 w-28 animate-pulse rounded bg-muted align-middle'
              />
            )}
          </b>
          {layout === 'table' ? (
            <span className='truncate text-xs font-normal text-muted-foreground'>
              {kindText}
            </span>
          ) : (
            <span className='text-xs font-normal text-muted-foreground'>
              {kindText}
              {', '}
              {due
                ? t('accountingPayment.references.dueLine', { date: due })
                : ''}
              {due ? ', ' : ''}
              {t('accountingPayment.references.owedLine', {
                amount: money(values.outstandingAmount ?? ''),
              })}
            </span>
          )}
        </span>
      );
    }
    if (column.key === 'dueDate')
      return (
        <span className='font-normal tabular-nums'>
          {dateOf(values.dueDate)}
        </span>
      );
    if (column.key === 'totalAmount')
      return (
        <span className='font-normal tabular-nums'>
          {money(values.totalAmount ?? '')}
        </span>
      );
    if (column.key === 'outstandingAmount')
      return (
        <span className='tabular-nums font-normal'>
          {money(values.outstandingAmount ?? '')}
        </span>
      );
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
          label={`${column.header} ${known ?? ''}`}
          value={values.allocatedAmount ?? ''}
          onChange={(next) => update(row, 'allocatedAmount', next)}
          head={head}
          money
          invalid={invalid}
        />
      </div>
    );
  };

  /** What an allocation row has besides its columns: the account and the bill number as a sub-line, the term as an input. */
  const details = (row: LineDraft, index: number): DocDetail[] => {
    const values = row.values;
    const found: DocDetail[] = [];
    const read = (name: string, money_ = false): void => {
      const value = values[name];
      if (!value || (money_ && amountOf(value) === 0)) return;
      const field = fieldOf(name);
      found.push({
        key: name,
        label: t(field?.title ?? name),
        kind: 'info',
        value: money_
          ? money(value)
          : readValue(field, value, refs, t) || value,
      });
    };
    read('billNo');
    read('account');
    read('paymentTermOutstanding', true);
    read('paymentTermDiscount', true);
    const term = fieldOf('paymentTerm');
    const locked = holds(REFERENCE_RULES.readOnly?.paymentTerm, { values });
    if (term && editing && !locked)
      found.push({
        key: 'paymentTerm',
        label: t(term.title),
        kind: 'edit',
        node: (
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
        ),
      });
    else read('paymentTerm');
    return found;
  };

  return (
    <DocLines<LineDraft & { readonly id: string }>
      mode={editing ? 'edit' : 'view'}
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      renderCell={(row, column, index, layout) => {
        const cell = renderCell(row, column, index, layout);
        // While reading, every cell starts on the first line of the row's number and arrow.
        return layout === 'table' && !editing ? (
          <div className='min-w-0 pt-1.5 leading-5 pointer-coarse:pt-3'>
            {cell}
          </div>
        ) : (
          cell
        );
      }}
      renderDetails={(row, index) => details(row, index)}
      onRemove={
        editing
          ? (row) => onChange?.(rows.filter((item) => key(item) !== row.id))
          : undefined
      }
      rowErrors={rowErrors}
      openControl={openControl ?? ownControl}
      rowLabel={(row) => numbers[row.values.referenceName ?? ''] || row.key}
    />
  );
}
