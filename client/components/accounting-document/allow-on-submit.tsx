import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Landmark } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { PickField, SwitchFilter } from '#components/accounting-report/filters';
import { DatePicker } from '#components/date-picker';
import { DocBar } from '#components/document-form/doc-bar';
import {
  DocDetailUpdateContext,
  type DocDetail,
  type DocDetailUpdate,
} from '#components/document-form/doc-line-details';
import { recordPath } from '#components/record-page/model';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';
import { useHiddenFields } from '#lib/features';

import { ExtraCell } from '../../pages/accounting/dimensions/extra-cell.js';
import { useDimensions } from '../../pages/accounting/dimensions/use-dimensions.js';

import {
  AllowOnSubmitContext,
  useAllowOnSubmit,
  type AllowOnSubmit,
} from './allow-on-submit-context.js';
import {
  ALLOW_ON_SUBMIT_FIELDS,
  type AllowOnSubmitField,
} from './allow-on-submit-fields.js';

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

export function AllowOnSubmitProvider({
  type,
  record,
  lines = {},
  label,
  enabled = true,
  canUpdate = true,
  onSaved,
  children,
}: {
  readonly type: string;
  readonly record: Readonly<Record<string, unknown>>;
  /** The stored rows of each line table that has editable columns, by the server's line key. */
  readonly lines?: Readonly<
    Record<
      string,
      readonly {
        readonly id: string;
        readonly values: Readonly<Record<string, string>>;
      }[]
    >
  >;
  /** The name of a field, as the voucher's form calls it. */
  readonly label: (key: string) => string;
  /** `false` for anyone but an approved voucher: the children are drawn as they are. */
  readonly enabled?: boolean;
  /** The person may change the document (`permissions.update`); `false`: its fields read as text and "Cập nhật" never shows. */
  readonly canUpdate?: boolean;
  readonly onSaved?: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const fixed = ALLOW_ON_SUBMIT_FIELDS[type];
  // What a switched-off part hides (accounts, cost centre, project with Kế toán off) has no cell here either.
  const hidden = useHiddenFields(type);
  // The project always shows (ERPNext's `project` is an ordinary field); a dimension only while it is enabled and active.
  const { active, enabled: extrasOn } = useDimensions();
  const spec = useMemo(() => {
    if (!fixed) return fixed;
    // The dimensions are as many as the company made: each one follows the project wherever the project is listed.
    const withDimensions = (
      columns: readonly AllowOnSubmitField[],
    ): readonly AllowOnSubmitField[] =>
      columns.flatMap((field) =>
        field.key === 'project' && field.kind === 'extra'
          ? [
              field,
              ...(extrasOn
                ? active.map((item): AllowOnSubmitField => ({
                    key: item.fieldname,
                    kind: 'extra',
                  }))
                : []),
            ]
          : [field],
      );
    return {
      head: withDimensions(fixed.head).filter(
        (field) =>
          !hidden.field(field.key) &&
          !(field.kind === 'extra' && hidden.field('project')),
      ),
      lines: Object.fromEntries(
        Object.entries(fixed.lines).map(([table, columns]) => [
          table,
          withDimensions(columns).filter(
            (field) =>
              !hidden.line(table, field.key) &&
              !(field.kind === 'extra' && hidden.line(table, 'project')),
          ),
        ]),
      ),
    };
  }, [fixed, active, extrasOn, hidden]);
  const id = text(record.id);
  const [typed, setTyped] = useState<Record<string, string | boolean>>({});
  const [cells, setCells] = useState<Record<string, string>>({});
  const [seen, setSeen] = useState(record);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // The record was read again (a save, a reload): the form starts from it.
  if (seen !== record) {
    setSeen(record);
    setTyped({});
    setCells({});
  }
  const stored = (field: AllowOnSubmitField): string | boolean =>
    field.kind === 'switch'
      ? Boolean(record[field.key])
      : text(record[field.key]);
  const head = (field: AllowOnSubmitField): string | boolean =>
    field.key in typed ? typed[field.key] : stored(field);
  const cellKey = (table: string, rowId: string, column: string): string =>
    `${table}\u0000${rowId}\u0000${column}`;
  const cell: AllowOnSubmit['cell'] = (table, row, column) =>
    cells[cellKey(table, row.id, column)] ?? row.values[column] ?? '';
  const changedHead = (spec?.head ?? []).filter(
    (field) => head(field) !== stored(field),
  );
  // The rows whose cells moved, in the server's shape: `{ values: { id, column: value } }`.
  const movedRows = Object.entries(spec?.lines ?? {}).flatMap(
    ([table, columns]) =>
      (lines[table] ?? []).flatMap((row) => {
        const set = Object.fromEntries(
          columns
            .filter(
              (column) =>
                cell(table, row, column.key) !== (row.values[column.key] ?? ''),
            )
            .map((column) => [
              column.key,
              cell(table, row, column.key) || null,
            ]),
        );
        return Object.keys(set).length
          ? [{ table, row: { values: { id: row.id, ...set } } }]
          : [];
      }),
  );
  const dirty =
    changedHead.length +
    movedRows.reduce(
      (sum, item) => sum + Object.keys(item.row.values).length - 1,
      0,
    );

  const save = async (): Promise<void> => {
    if (!dirty || saving || !spec) return;
    const values = Object.fromEntries(
      changedHead.map((field) => {
        const value = head(field);
        return [field.key, field.kind === 'switch' ? value : value || null];
      }),
    );
    const byTable = movedRows.reduce<
      Record<string, { values: Record<string, unknown> }[]>
    >(
      (held, item) => ({
        ...held,
        [item.table]: [...(held[item.table] ?? []), item.row],
      }),
      {},
    );
    const body = {
      values,
      ...(movedRows.length ? { lines: byTable } : {}),
    };
    const path = recordPath(type, id);
    setSaving(true);
    setProblem('');
    try {
      const done = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!done) return;
      setTyped({});
      setCells({});
      toaster.show({
        type: 'success',
        title: t('accountingPayment.allowOnSubmit.saved'),
      });
      announceDataChange({ scopes: [`documents/${type}`] });
      onSaved?.();
    } catch (error) {
      settleSubmission(submission, error);
      setProblem(
        error instanceof Error
          ? error.message
          : t('accountingPayment.allowOnSubmit.failed'),
      );
    } finally {
      setSaving(false);
    }
  };

  const value: AllowOnSubmit | null =
    enabled && spec
      ? {
          type,
          canUpdate,
          spec,
          label,
          head,
          setHead: (key, next) => {
            setProblem('');
            setTyped((held) => ({ ...held, [key]: next }));
          },
          cell,
          setCell: (table, rowId, column, next) => {
            setProblem('');
            setCells((held) => ({
              ...held,
              [cellKey(table, rowId, column)]: next,
            }));
          },
          discardRow: (table, rowId) => {
            const prefix = `${table}\u0000${rowId}\u0000`;
            setCells((held) =>
              Object.fromEntries(
                Object.entries(held).filter(([key]) => !key.startsWith(prefix)),
              ),
            );
          },
          dirty,
          saving,
          problem,
          save,
          discard: () => {
            setTyped({});
            setCells({});
            setProblem('');
          },
        }
      : null;
  // The line popup's foot offers the bar's own "Cập nhật" while a field there is changed (owner 2026-12-07).
  const updateLabel = t('accountingPayment.allowOnSubmit.update');
  // `save` closes over what is typed, so the popup calls the newest one through a ref, not the one of the render that built it.
  const saveRef = useRef<() => Promise<void>>(save);
  useEffect(() => {
    saveRef.current = save;
  });
  const live = value !== null;
  const popupDirty = value ? value.dirty > 0 : false;
  const popupSaving = value?.saving ?? false;
  const popupProblem = value?.problem ?? '';
  // The value is rebuilt every render; what the popup reads is these four, so its context changes only with them.
  const popupUpdate = useMemo<DocDetailUpdate | null>(
    () =>
      live
        ? {
            label: updateLabel,
            dirty: popupDirty,
            saving: popupSaving,
            problem: popupProblem,
            onUpdate: () => void saveRef.current(),
          }
        : null,
    [live, updateLabel, popupDirty, popupSaving, popupProblem],
  );
  return (
    <AllowOnSubmitContext.Provider value={value}>
      <DocDetailUpdateContext.Provider value={popupUpdate}>
        {children}
      </DocDetailUpdateContext.Provider>
    </AllowOnSubmitContext.Provider>
  );
}

const SOURCE = {
  costCenter: 'accounting/options/costCenter',
  account: 'accounting/options/account',
} as const;

/** One control for a cell or a head field, by the field's kind. */
function Control({
  type,
  field,
  name,
  value,
  onChange,
  clamp,
}: {
  readonly type: string;
  readonly field: AllowOnSubmitField;
  readonly name: string;
  readonly value: string | boolean;
  readonly onChange: (next: string | boolean) => void;
  readonly clamp?: 1 | 2;
}): ReactElement {
  const { t } = useTranslation();
  const extraId = useId();
  if (field.kind === 'extra')
    return (
      <ExtraCell
        name={field.key}
        label={name}
        voucherType={type}
        id={extraId}
        value={String(value)}
        onChange={(next) => onChange(next)}
      />
    );
  if (field.kind === 'switch')
    return (
      <SwitchFilter
        label={name}
        checked={Boolean(value)}
        onChange={(next) => onChange(next)}
      />
    );
  if (field.kind === 'text')
    // A name can be long (a party's full name): the box grows with it instead of cutting it at the edge.
    return (
      <Textarea
        aria-label={name}
        rows={1}
        className='min-h-9 resize-none py-1.5 break-words pointer-coarse:min-h-11'
        value={String(value)}
        onChange={(event) => onChange(event.target.value.replace(/\n/g, ' '))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
    );
  if (field.kind === 'date')
    return (
      <DatePicker
        label={name}
        placeholder={t('datePicker.placeholder')}
        value={String(value)}
        onChange={(next) => onChange(next)}
      />
    );
  return (
    <PickField
      label={name}
      noun={name}
      source={SOURCE[field.kind]}
      value={String(value)}
      className='w-full'
      clamp={clamp}
      onChange={(next) => onChange(next)}
      icon={Landmark}
      emptyText={t('accountingPayment.allowOnSubmit.none')}
    />
  );
}

/** The control of a head field the voucher allows editing, or `null` for any other. */
export function AllowHead({
  name,
}: {
  readonly name: string;
}): ReactElement | null {
  const allow = useAllowOnSubmit();
  const field = allow?.spec.head.find((item) => item.key === name);
  if (!allow || !field) return null;
  return (
    <Control
      type={allow.type}
      field={field}
      name={allow.label(name)}
      value={allow.head(field)}
      onChange={(next) => allow.setHead(name, next)}
    />
  );
}

/**
 * The editable columns of one line row, as details of the line (`kind: 'afterSubmit'`): the detail panel draws them under
 * "Sửa được sau khi duyệt". A cell typed and not saved marks the line "Đã sửa". `[]` for a row of a table that has none.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the cell details sit beside the provider and the cells they draw
export function allowCellDetails(
  allow: AllowOnSubmit | null,
  table: string,
  row: {
    readonly id: string;
    readonly values: Readonly<Record<string, string>>;
  },
  labels: (column: string) => string,
  /** The stored value of a column as text, for a person who may not change the document. */
  read: (column: string) => ReactNode,
  skip: readonly string[] = [],
): DocDetail[] {
  const columns = allow?.spec.lines[table];
  if (!allow || !columns?.length) return [];
  return columns
    .filter((column) => !skip.includes(column.key))
    .map((column): DocDetail => {
      if (!allow.canUpdate)
        return {
          key: column.key,
          label: labels(column.key),
          kind: 'info',
          value: read(column.key),
        };
      const value = allow.cell(table, row, column.key);
      const changed = value !== (row.values[column.key] ?? '');
      return {
        key: column.key,
        label: labels(column.key),
        kind: 'afterSubmit',
        changed,
        node: (
          <AllowCellField
            allow={allow}
            table={table}
            row={row}
            column={column}
            label={labels(column.key)}
            changed={changed}
          />
        ),
      };
    });
}

function AllowCellField({
  allow,
  table,
  row,
  column,
  label,
  changed,
}: {
  readonly allow: AllowOnSubmit;
  readonly table: string;
  readonly row: {
    readonly id: string;
    readonly values: Readonly<Record<string, string>>;
  };
  readonly column: AllowOnSubmitField;
  readonly label: string;
  readonly changed: boolean;
}): ReactElement {
  return (
    <div
      data-slot='allow-on-submit-cell'
      data-changed={changed || undefined}
      // The frame (1px + 6px of room) hangs outside the column by the same 7px in both states, so the label lines up with
      // the "Thông tin" fields and the blue frame of an edited field moves nothing (owner 2026-12-07).
      className={
        changed
          ? '-m-[7px] flex min-w-0 flex-col gap-1 rounded-lg border border-primary p-1.5'
          : '-m-[7px] flex min-w-0 flex-col gap-1 border border-transparent p-1.5'
      }
    >
      <span className='text-xs text-muted-foreground'>{label}</span>
      <Control
        type={allow.type}
        field={column}
        name={label}
        value={allow.cell(table, row, column.key)}
        clamp={1}
        onChange={(next) =>
          allow.setCell(table, row.id, column.key, String(next))
        }
      />
    </div>
  );
}

/**
 * Frappe's "Update": the bar shows once a field changed and holds the primary button; "Bỏ thay đổi" puts the stored values
 * back. `null` while nothing changed.
 */
export function AllowUpdateBar(): ReactElement | null {
  const { t } = useTranslation();
  const allow = useAllowOnSubmit();
  if (!allow || (!allow.dirty && !allow.problem)) return null;
  return (
    // `contents`: the bar is sticky to the foot of the document frame, so its parent must be the frame, not this wrapper.
    <div data-slot='allow-on-submit-bar' className='contents'>
      {allow.problem ? (
        <p role='alert' className='px-3 py-2 text-sm text-destructive'>
          {allow.problem}
        </p>
      ) : null}
      <DocBar
        edited={allow.dirty}
        onDiscard={allow.discard}
        busy={allow.saving}
        primary={{
          label: t('accountingPayment.allowOnSubmit.update'),
          shortcut: 'Ctrl S',
          onSelect: () => void allow.save(),
          disabled: !allow.dirty,
        }}
      />
    </div>
  );
}
