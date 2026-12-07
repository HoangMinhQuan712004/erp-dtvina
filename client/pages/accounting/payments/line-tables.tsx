import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import { allowCellDetails } from '#components/accounting-document/allow-on-submit';
import { useAllowOnSubmit } from '#components/accounting-document/allow-on-submit-context';
import {
  DocField,
  DocLines,
  DocSwitchField,
  type DocDetail,
  type DocLineColumn,
} from '#components/document-form';
import type { CatalogRefs, DescribedField } from '#components/document-list';

import { holds, type LineRules } from '../../catalogs/conditions.js';
import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { DocControl } from './doc-control.js';
import { DEDUCTION_RULES, TAX_RULES } from './kinds.js';
import { useLinkTitles } from '../line-title.js';
import { readValue } from './read-value.js';
import { useDimensions } from '../dimensions/use-dimensions.js';

/**
 * The deductions and the taxes of a payment, each a `DocLines` table edited in place (docs/design/accounting-ui.md, "Làm
 * lại 2", 3.3 and 3.4). The cells are drawn by `DocControl`, the rules (what is required, what the other cells lock) are
 * the screen's `DEDUCTION_RULES` and `TAX_RULES`, unchanged.
 */

interface TableProps {
  readonly rows: readonly LineDraft[];
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  readonly fields: readonly DescribedField[];
  readonly head: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly problems: Readonly<Record<string, string>>;
  readonly language: string;
  readonly idPrefix: string;
  /** A new row's values. */
  readonly newRow?: () => LineDraft;
  /** The row the error strip asks to open. */
  readonly openRowId?: string | null;
  readonly onOpenRowChange?: (id: string | null) => void;
}

interface Row extends LineDraft {
  readonly id: string;
}

const withId = (rows: readonly LineDraft[]): Row[] =>
  rows.map((row) => ({ ...row, id: row.key }));

function useLineTable(
  line: 'deductions' | 'taxes',
  rules: LineRules,
  {
    rows,
    onChange,
    fields,
    head,
    refs,
    problems,
    language,
    idPrefix,
  }: TableProps,
) {
  const { t } = useTranslation();
  const editing = Boolean(onChange);
  const fieldOf = (name: string): DescribedField | undefined =>
    fields.find((item) => item.name === name);
  const update = (row: LineDraft, name: string, value: string): void =>
    onChange?.(
      rows.map((item) =>
        item.key === row.key
          ? { ...item, values: { ...item.values, [name]: value } }
          : item,
      ),
    );
  const errorOf = (index: number, name?: string): string | undefined => {
    const prefix = `lines.${line}.${index}.`;
    const found = Object.entries(problems).filter(([path]) =>
      name ? path === `${prefix}${name}` : path.startsWith(prefix),
    );
    return found.length ? found.map(([, text]) => text).join(' ') : undefined;
  };
  const cell = (
    row: LineDraft,
    index: number,
    name: string,
    options: { readonly money?: boolean; readonly percent?: boolean } = {},
  ): ReactElement | null => {
    const field = fieldOf(name);
    if (!field) return null;
    const values = row.values;
    const label = t(field.title);
    const locked = holds(rules.readOnly?.[name], { values, parent: head });
    const needed =
      holds(rules.mandatory?.[name], { values, parent: head }) ||
      holds(rules.expected?.[name], { values, parent: head });
    if (!editing)
      return (
        <span className='tabular-nums'>
          {options.money
            ? formatAmount(values[name] || '0', language)
            : options.percent
              ? `${formatAmount(values[name] || '0', language)}%`
              : field.type === 'catalog' && field.catalog
                ? (refs?.[field.catalog]?.[values[name] ?? '']?.name ?? '')
                : field.type === 'choice'
                  ? t(
                      field.options?.find((item) => item.value === values[name])
                        ?.title ?? '',
                      { defaultValue: values[name] ?? '' },
                    )
                  : (values[name] ?? '')}
        </span>
      );
    return (
      <div data-part={name} className='w-full min-w-0'>
        <DocControl
          field={field}
          line={line}
          id={fieldId(idPrefix, `${line}-${index}-${name}`)}
          label={label}
          value={values[name] ?? ''}
          onChange={(next) => update(row, name, next)}
          head={head}
          refs={refs}
          money={options.money}
          percent={options.percent}
          disabled={locked}
          clearable={!needed}
          invalid={Boolean(errorOf(index, name))}
          bare
        />
      </div>
    );
  };
  const rowErrors = Object.fromEntries(
    rows.flatMap((row, index) => {
      const text = errorOf(index);
      return text ? [[row.key, text] as const] : [];
    }),
  );
  return { t, editing, fieldOf, update, cell, rowErrors, language };
}

export function DeductionsTable(props: TableProps): ReactElement {
  const { rows, onChange, newRow, openRowId, onOpenRowChange } = props;
  const { t, editing, cell, fieldOf, update, rowErrors } = useLineTable(
    'deductions',
    DEDUCTION_RULES,
    props,
  );
  const { active: dimensions, enabled: dimensionsOn } = useDimensions();
  const allow = useAllowOnSubmit();
  // The panel's head names the line by its account, also one just picked on a draft.
  const titleOf = useLinkTitles(
    props.refs,
    props.rows.map((row) => ({
      field: fieldOf('account'),
      value: row.values.account,
    })),
  );
  /** A dimension or project cell of a row's details: an input while the payment is edited, else its value as text. */
  const detail = (
    row: LineDraft,
    index: number,
    name: string,
    label: string,
  ): DocDetail | null => {
    const field = fieldOf(name);
    if (!field) return null;
    if (!editing)
      return {
        key: name,
        label,
        kind: 'info',
        value: readValue(field, row.values[name] ?? '', props.refs, t),
      };
    const id = fieldId(props.idPrefix, `deductions-${index}-${name}`);
    return {
      key: name,
      label,
      kind: 'edit',
      node: (
        <DocField key={name} label={label} htmlFor={id}>
          <DocControl
            field={field}
            line='deductions'
            id={id}
            label={label}
            value={row.values[name] ?? ''}
            onChange={(next) => update(row, name, next)}
            head={props.head}
            refs={props.refs}
          />
        </DocField>
      ),
    };
  };
  const columns = useMemo<readonly DocLineColumn[]>(
    () => [
      {
        key: 'account',
        header: t('accountingPayment.columns.account'),
        role: 'name',
        width: 'minmax(11rem,1.2fr)',
      },
      {
        key: 'costCenter',
        header: t('accountingPayment.columns.costCenter'),
        role: 'text',
        width: 'minmax(8rem,1fr)',
      },
      {
        key: 'amount',
        header: t('accountingPayment.columns.deductionAmount'),
        role: 'rate',
        // `trackOf` raises the name and text columns to 13rem and 11rem, so with this column at 9.5rem the four columns, the
        // index and the actions came to 785px in a 782px body (a 3px sideways bar, audit 10b); 8rem leaves them 30px to spare.
        width: editing ? '8rem' : 'minmax(7rem,max-content)',
      },
      {
        key: 'description',
        header: t('accountingPayment.columns.description'),
        role: 'text',
        width: 'minmax(8rem,1fr)',
      },
    ],
    [t, editing],
  );
  return (
    <DocLines<Row>
      mode={editing ? 'edit' : 'view'}
      rows={withId(rows)}
      columns={columns}
      addLabel={t('accountingPayment.deductionsEditor.add')}
      onAdd={
        editing && newRow ? () => onChange?.([...rows, newRow()]) : undefined
      }
      onRemove={
        editing
          ? (row) => onChange?.(rows.filter((item) => item.key !== row.id))
          : undefined
      }
      rowErrors={rowErrors}
      openRowId={openRowId}
      onOpenRowChange={onOpenRowChange}
      rowLabel={(_row, index) =>
        t('accountingPayment.deductionRow', { index: index + 1 })
      }
      rowTitle={(row) => titleOf(fieldOf('account'), row.values.account)}
      renderCell={(row, column, index) =>
        cell(row, index, column.key, { money: column.key === 'amount' })
      }
      renderDetails={(row, index) =>
        // The dimensions and the project of the row, in its details, not columns (ERPNext shows them in the row's form); on an
        // approved payment the cost centre is an after-approval cell.
        [
          ...allowCellDetails(
            allow,
            'deductions',
            { id: row.key, values: row.values },
            () => t('accountingPayment.columns.costCenter'),
            (column) =>
              readValue(
                fieldOf(column),
                row.values[column] ?? '',
                props.refs,
                t,
              ),
          ),
          ...dimensions.map((item) =>
            detail(row, index, item.fieldname, item.label),
          ),
          dimensionsOn
            ? detail(
                row,
                index,
                'project',
                t('accounting.dimension.fields.project'),
              )
            : null,
        ].filter((item): item is DocDetail => item !== null)
      }
      onDiscardRow={(row) => allow?.discardRow('deductions', row.id)}
      detailsLocked={Boolean(allow) && !allow?.canUpdate}
    />
  );
}

export function TaxesTable(props: TableProps): ReactElement {
  const {
    rows,
    onChange,
    newRow,
    openRowId,
    onOpenRowChange,
    head,
    refs,
    idPrefix,
    language,
  } = props;
  const { t, editing, cell, fieldOf, update, rowErrors } = useLineTable(
    'taxes',
    TAX_RULES,
    props,
  );
  const { active: dimensions, enabled: dimensionsOn } = useDimensions();
  const titleOf = useLinkTitles(
    refs,
    props.rows.map((row) => ({
      field: fieldOf('accountHead'),
      value: row.values.accountHead,
    })),
  );
  const columns = useMemo<readonly DocLineColumn[]>(
    () => [
      {
        key: 'chargeType',
        header: t('accountingPayment.columns.chargeType'),
        role: 'name',
        width: 'minmax(11rem,1fr)',
      },
      {
        key: 'accountHead',
        header: t('accountingPayment.columns.accountHead'),
        role: 'text',
        // 8rem: with the 13rem name, three figures and the bin the table fits the 666px of a 1166px window (coordinator 2026-12-08).
        width: 'minmax(8rem,1fr)',
      },
      {
        key: 'rate',
        header: t('accountingPayment.columns.rate'),
        role: 'rate',
        width: editing ? '5.5rem' : '5rem',
      },
      {
        key: 'taxAmount',
        header: t('accountingPayment.columns.taxAmount'),
        role: 'rate',
        width: editing ? '7rem' : 'minmax(7rem,max-content)',
      },
      {
        key: 'addDeductTax',
        header: t('accountingPayment.columns.addDeduct'),
        // `amount`, not `text`: a text column is raised to 11rem, and the five columns came to 881px in a 780px body ("Cộng hay trừ"
        // cut, a sideways bar, owner 2026-12-08). Now 13 + 11 + 5.5 + 7 + 7rem, the index and the actions are 696px + 73px.
        role: 'amount',
        width: '6rem',
      },
    ],
    [t, editing],
  );
  const details = (row: LineDraft, index: number): DocDetail[] => {
    const values = row.values;
    const idOf = (name: string) => fieldId(idPrefix, `taxes-${index}-${name}`);
    const typed = (name: string): DocDetail | null => {
      const field = fieldOf(name);
      if (!field) return null;
      if (!holds(TAX_RULES.depends?.[name], { values, parent: head }, true))
        return null;
      const label = t(field.title);
      if (!editing)
        return {
          key: name,
          label,
          kind: 'info',
          value: readValue(field, values[name] ?? '', refs, t),
        };
      const needed = holds(TAX_RULES.mandatory?.[name], {
        values,
        parent: head,
      });
      return {
        key: name,
        label,
        kind: 'edit',
        node: (
          <DocField
            key={name}
            label={label}
            required={needed}
            htmlFor={idOf(name)}
          >
            <DocControl
              field={field}
              line='taxes'
              id={idOf(name)}
              label={label}
              value={values[name] ?? ''}
              onChange={(next) => update(row, name, next)}
              head={head}
              refs={refs}
              clearable={!needed}
            />
          </DocField>
        ),
      };
    };
    const shown = (name: string): DocDetail | null => {
      const field = fieldOf(name);
      const value = values[name];
      if (!field || !value || Number(value) === 0) return null;
      return {
        key: name,
        label: t(field.title),
        kind: 'info',
        value: formatAmount(value, language),
      };
    };
    const included = fieldOf('includedInPaidAmount');
    const includedDetail: DocDetail | null = included
      ? editing
        ? {
            key: 'includedInPaidAmount',
            label: t(included.title),
            kind: 'edit',
            node: (
              <DocSwitchField
                label={t(included.title)}
                checked={values.includedInPaidAmount === 'true'}
                onCheckedChange={(next) =>
                  update(row, 'includedInPaidAmount', next ? 'true' : '')
                }
              />
            ),
          }
        : values.includedInPaidAmount === 'true'
          ? {
              key: 'includedInPaidAmount',
              label: t(included.title),
              kind: 'info',
              value: t('dataTable.filter.yes'),
            }
          : null
      : null;
    return [
      typed('rowId'),
      typed('description'),
      typed('costCenter'),
      ...dimensions.map((item) => typed(item.fieldname)),
      dimensionsOn ? typed('project') : null,
      includedDetail,
      shown('total'),
      shown('netAmount'),
    ].filter((item): item is DocDetail => item !== null);
  };
  return (
    <DocLines<Row>
      mode={editing ? 'edit' : 'view'}
      rows={withId(rows)}
      columns={columns}
      addLabel={t('accountingPayment.taxesEditor.add')}
      onAdd={
        editing && newRow ? () => onChange?.([...rows, newRow()]) : undefined
      }
      onRemove={
        editing
          ? (row) => onChange?.(rows.filter((item) => item.key !== row.id))
          : undefined
      }
      rowErrors={rowErrors}
      openRowId={openRowId}
      onOpenRowChange={onOpenRowChange}
      rowLabel={(_row, index) =>
        t('accountingPayment.taxRow', { index: index + 1 })
      }
      rowTitle={(row) =>
        titleOf(fieldOf('accountHead'), row.values.accountHead)
      }
      renderCell={(row, column, index) =>
        cell(row, index, column.key, {
          money: column.key === 'taxAmount',
          percent: column.key === 'rate',
        })
      }
      renderDetails={(row, index) => details(row, index)}
    />
  );
}
