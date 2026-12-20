import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import type { CatalogRefs, DescribedField } from '#components/document-list';
import {
  DocLines,
  useOpenRowControl,
  type DocLineColumn,
  type OpenRowControl,
} from '#components/document-form';

import { NumberCell } from '../accounting/invoices/number-cell.js';
import { DocControl } from '../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type LineDraft,
} from '../catalogs/form-model.js';
import { fieldId } from '../catalogs/noun.js';
import { newLineKey, numberOf } from '../purchasing/model.js';
import { useRecordReader } from '../purchasing/shared-hooks.js';

/** A line's name on a phone card: bold, and without the picker's own arrow beside the card's. */
const CARD_NAME =
  'min-w-0 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold';

/**
 * The table of operations of a BOM and of a routing: ERPNext's one child (BOM Operation) in both, so one component draws both
 * (operation, station, minutes; the hour rate and the cost with Kế toán on). It holds no state of its own: the rows are the
 * host's draft, a change goes up through `onChange`. Left out, `onChange` makes it a read table. It is a `DocLines` table, so
 * it has the column settings, the widths and the order a person keeps like every table of the application.
 */
export function OperationLines({
  docType,
  lineFields,
  rows,
  onChange,
  problems,
  refs,
  idPrefix,
  tableId,
  noAccounting,
  openControl,
  perLabel,
}: {
  /** What the time is for, "1.000 cái": the read table's time column says "Thời gian cho 1.000 cái" and shows hours and minutes. */
  readonly perLabel?: string;
  /** The type whose option endpoints the pickers use. */
  readonly docType: string;
  readonly lineFields: readonly DescribedField[];
  readonly rows: readonly LineDraft[];
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  /** Problems by path, `lines.operations.<index>.<field>`. */
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly tableId: string;
  readonly noAccounting: boolean;
  /** The host's open-row control, so its error strip can open the row of an error. */
  readonly openControl?: OpenRowControl;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const own = useOpenRowControl();
  const openRow = openControl ?? own;
  const record = useRecordReader();
  const live = Boolean(onChange);
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  });
  const commit = (next: readonly LineDraft[]): void => {
    rowsRef.current = next;
    onChange?.(next);
  };
  const patchRow = (
    key: string,
    change: (held: LineDraft['values']) => LineDraft['values'],
  ): void =>
    commit(
      rowsRef.current.map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );
  /** Choosing an operation brings its default station, if the row has none yet. */
  const pickOperation = (key: string, id: string): void => {
    patchRow(key, (held) => ({ ...held, operationId: id }));
    if (!id) return;
    void record('operation', id).then((found) => {
      const station = found ? textOf(found.defaultWorkstationId) : '';
      if (!station) return;
      patchRow(key, (held) =>
        held.operationId !== id || held.workstationId
          ? held
          : { ...held, workstationId: station },
      );
    });
  };
  const addRow = (): void =>
    commit([
      ...rowsRef.current,
      {
        key: newLineKey(rowsRef.current.length),
        values: { sequence: String(rowsRef.current.length + 1) },
      },
    ]);

  const text = (key: string, values?: Record<string, unknown>): string =>
    t(`manufacturingScreens.operations.${key}`, values);
  const fieldOf = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.operations.${index}.${name}`];
  const named = (catalog: string, id: string | undefined): string =>
    textOf(
      (
        refs as Record<string, Record<string, { name?: unknown }>> | undefined
      )?.[catalog]?.[id ?? '']?.name ?? '',
    );
  const idOf = (index: number, key: string): string =>
    fieldId(idPrefix, `operations-${index}-${key}`);
  /** Minutes as "1 giờ 15 phút" for the read table; the edit cell stays in minutes. */
  const duration = (value: number | string): string => {
    const total = Math.round(numberOf(value) * 100) / 100;
    const hours = Math.floor(total / 60);
    const minutes = Math.round((total - hours * 60) * 100) / 100;
    return [
      hours ? text('hours', { count: hours }) : '',
      minutes || !hours ? text('minutes', { count: minutes }) : '',
    ]
      .filter(Boolean)
      .join(' ');
  };
  const money = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value))), i18n.language);

  const picker = (
    row: LineDraft,
    index: number,
    name: 'operationId' | 'workstationId',
    onPick: (id: string) => void,
    placeholder: string,
  ): ReactNode => {
    const field = fieldOf(name);
    if (!field) return null;
    return (
      <DocControl
        docType={docType}
        field={field}
        line='operations'
        id={idOf(index, name)}
        label={t(field.title)}
        value={row.values[name] ?? ''}
        onChange={onPick}
        head={row.values}
        refs={refs}
        invalid={Boolean(errorOf(index, name))}
        clearable={false}
        bare
        placeholder={placeholder}
      />
    );
  };

  const columns: DocLineColumn[] = [
    {
      key: 'operation',
      header: text('operation'),
      role: live ? 'name' : 'text',
      width: 'minmax(8rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'workstation',
      header: text('workstation'),
      role: 'text',
      width: live ? '14rem' : 'minmax(12.5rem,1.3fr)',
      card: 'full',
    },
    {
      key: 'time',
      header:
        !live && perLabel ? text('timeFor', { per: perLabel }) : text('time'),
      role: live ? 'quantity' : 'text',
      width: live ? '7rem' : 'minmax(9.5rem,0.8fr)',
      required: true,
      card: 'pair',
      wrapHeader: true,
    },
    ...(noAccounting
      ? []
      : [
          {
            key: 'hourRate',
            header: text('hourRate'),
            role: 'rate' as const,
            width: 'minmax(5rem,9rem)',
            card: 'pair' as const,
          },
          {
            key: 'cost',
            header: text('cost'),
            role: live ? ('amount' as const) : ('rate' as const),
            width: 'minmax(5.5rem,10rem)',
            card: 'pair' as const,
          },
        ]),
  ];

  const cell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    switch (column.key) {
      case 'operation':
        return live ? (
          picker(
            row,
            index,
            'operationId',
            (next) => pickOperation(row.key, next),
            text('pickOperation'),
          )
        ) : (
          <span className='font-medium break-words'>
            {named('operation', row.values.operationId)}
          </span>
        );
      case 'workstation':
        return live ? (
          picker(
            row,
            index,
            'workstationId',
            (next) =>
              patchRow(row.key, (held) => ({ ...held, workstationId: next })),
            text('pickWorkstation'),
          )
        ) : (
          <span className='break-words'>
            {named('workstation', row.values.workstationId)}
          </span>
        );
      case 'time':
        return live ? (
          <NumberCell
            id={idOf(index, 'timeInMins')}
            value={row.values.timeInMins ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, timeInMins: next }))
            }
            unit='number'
            label={text('time')}
            invalid={Boolean(errorOf(index, 'timeInMins'))}
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        ) : (
          <span className='tabular-nums'>
            {duration(row.values.timeInMins ?? 0)}
          </span>
        );
      case 'hourRate':
        return (
          <span className='tabular-nums'>
            {money(row.values.hourRate ?? 0)}
          </span>
        );
      case 'cost':
        return (
          <span className='tabular-nums'>
            {money(row.values.operatingCost ?? 0)}
          </span>
        );
      default:
        return null;
    }
  };

  const sum = (column: DocLineColumn): ReactNode =>
    column.key === 'operation' ? (
      text('total')
    ) : column.key === 'time' ? (
      <span className='font-semibold tabular-nums'>
        {duration(
          rows.reduce(
            (total, row) => total + numberOf(row.values.timeInMins),
            0,
          ),
        )}
      </span>
    ) : column.key === 'cost' ? (
      <span className='font-semibold tabular-nums'>
        {money(
          rows.reduce(
            (total, row) => total + numberOf(row.values.operatingCost),
            0,
          ),
        )}
      </span>
    ) : null;

  return (
    <div data-slot='operation-lines' className='min-w-0'>
      <DocLines<LineDraft & { readonly id: string }>
        mode={live ? 'edit' : 'view'}
        tableId={tableId}
        rows={rows.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        renderCell={(row, column, index, layout) =>
          layout === 'card' && column.key === 'operation' ? (
            <div
              className={cn(
                CARD_NAME,
                row.values.operationId && '[&_svg]:hidden',
              )}
            >
              {cell(row, column, index)}
            </div>
          ) : (
            <div
              className={cn(
                column.key === 'operation' || column.key === 'workstation'
                  ? 'flex min-h-8 min-w-0 items-center pointer-coarse:min-h-11'
                  : 'flex min-h-8 w-full items-center justify-end pointer-coarse:min-h-11',
              )}
            >
              {cell(row, column, index)}
            </div>
          )
        }
        footer={live || rows.length === 0 ? undefined : sum}
        cellDeps={[t, i18n.language, refs, live, problems, noAccounting]}
        addLabel={live ? text('add') : undefined}
        onAdd={live ? addRow : undefined}
        onRemove={
          live
            ? (row) =>
                commit(rowsRef.current.filter((one) => one.key !== row.id))
            : undefined
        }
        openControl={openRow}
        rowLabel={(_row, index) =>
          t('manufacturingScreens.operations.rowLabel', { number: index + 1 })
        }
        rowTitle={(row) => named('operation', row.values.operationId)}
      />
    </div>
  );
}
