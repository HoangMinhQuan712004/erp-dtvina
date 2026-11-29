import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Landmark, PencilIcon } from 'lucide-react';
import { useId, useState, type CSSProperties, type ReactElement } from 'react';

import { PickField, SwitchFilter } from '#components/accounting-report/filters';
import { DatePicker } from '#components/date-picker';
import { recordPath } from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import {
  AFTER_APPROVAL_FIELDS,
  type AfterApprovalField,
} from './after-approval-fields.js';

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** The rows of a line table an approved voucher may still edit a few cells of (an item's income account, its cost centre). */
export interface AfterApprovalRows {
  /** The server's line key (`items`, `taxes`). */
  readonly table: string;
  readonly title: string;
  readonly columns: readonly {
    readonly key: string;
    readonly label: string;
    readonly kind: 'costCenter' | 'account';
  }[];
  readonly rows: readonly {
    readonly id: string;
    /** What names the row ("1. Máy in A4"). */
    readonly name: string;
    /** The stored cells, by column. */
    readonly values: Readonly<Record<string, string>>;
  }[];
}

/**
 * "Sửa sau khi duyệt": the few fields an approved voucher may still change, in a card of their own above its fields, with
 * their own save. A change of a field the entries are made from (the cost centre, an account) writes the ledgers again on
 * the server (ERPNext's `on_update_after_submit`); the rest changes the row only.
 */
export function AfterApprovalEditor({
  type,
  id,
  record,
  label,
  rows = [],
  onSaved,
  open: openProp,
  onOpenChange,
}: {
  readonly type: string;
  readonly id: string;
  readonly record: Readonly<Record<string, unknown>>;
  /** The name of a field, as the voucher's form calls it. */
  readonly label: (key: string) => string;
  /** The line tables that may be edited too; the cells go in the same save as the head's. */
  readonly rows?: readonly AfterApprovalRows[];
  readonly onSaved?: () => void;
  /**
   * Whether the card is open, when the page holds that (a trigger in its header bar, so the closed editor takes no row of
   * its own). Left out, the editor keeps it and draws its own "Sửa sau khi duyệt" button while closed.
   */
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const baseId = useId();
  const fields = AFTER_APPROVAL_FIELDS[type] ?? [];
  const saved = (key: string, kind: AfterApprovalField['kind']) =>
    kind === 'switch' ? Boolean(record[key]) : text(record[key]);
  const [draft, setDraft] = useState<Record<string, string | boolean>>({});
  const [cells, setCells] = useState<Record<string, string>>({});
  const [seen, setSeen] = useState(record);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [openOwn, setOpenOwn] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openOwn;
  const setOpen = (next: boolean): void => {
    setOpenOwn(next);
    onOpenChange?.(next);
  };
  // The record was read again (a save, a reload): the card starts from it.
  if (seen !== record) {
    setSeen(record);
    setDraft({});
    setCells({});
  }
  if (!fields.length && !rows.length) return null;
  // Closed, the voucher shows its fields once, where they always were; the card opens on the person's ask.
  if (!open)
    return controlled ? null : (
      <div className='flex justify-end'>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          data-action='after-approval-open'
          onClick={() => setOpen(true)}
        >
          <PencilIcon aria-hidden />
          {t('accountingPayment.afterApproval.title')}
        </Button>
      </div>
    );
  const current = (field: AfterApprovalField) =>
    field.key in draft ? draft[field.key] : saved(field.key, field.kind);
  const changed = fields.filter(
    (field) => current(field) !== saved(field.key, field.kind),
  );
  const cellKey = (table: string, id: string, column: string) =>
    `${table}\u0000${id}\u0000${column}`;
  const cellValue = (
    table: AfterApprovalRows,
    row: AfterApprovalRows['rows'][number],
    column: string,
  ) => cells[cellKey(table.table, row.id, column)] ?? row.values[column] ?? '';
  /** The rows whose cells moved, in the server's shape: `{ values: { id, column: value } }`. */
  const movedRows = rows.flatMap((table) =>
    table.rows.flatMap((row) => {
      const set = Object.fromEntries(
        table.columns
          .filter(
            (column) =>
              cellValue(table, row, column.key) !==
              (row.values[column.key] ?? ''),
          )
          .map((column) => [
            column.key,
            cellValue(table, row, column.key) || null,
          ]),
      );
      return Object.keys(set).length
        ? [{ table: table.table, row: { values: { id: row.id, ...set } } }]
        : [];
    }),
  );
  const set = (key: string, value: string | boolean) => {
    setProblem('');
    setDraft((held) => ({ ...held, [key]: value }));
  };
  const save = async () => {
    if ((!changed.length && !movedRows.length) || saving) return;
    const values = Object.fromEntries(
      changed.map((field) => {
        const value = current(field);
        return [field.key, field.kind === 'switch' ? value : value || null];
      }),
    );
    const lines = movedRows.length
      ? movedRows.reduce<Record<string, { values: Record<string, unknown> }[]>>(
          (held, item) => ({
            ...held,
            [item.table]: [...(held[item.table] ?? []), item.row],
          }),
          {},
        )
      : undefined;
    const body = { values, ...(lines ? { lines } : {}) };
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
      setDraft({});
      setCells({});
      setOpen(false);
      toaster.show({
        type: 'success',
        title: t('accountingPayment.afterApproval.saved'),
      });
      announceDataChange({ scopes: [`documents/${type}`] });
      onSaved?.();
    } catch (error) {
      settleSubmission(submission, error);
      setProblem(
        error instanceof Error
          ? error.message
          : t('accountingPayment.afterApproval.failed'),
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <section
      data-slot='after-approval'
      aria-labelledby={`${baseId}-title`}
      className='@container/after flex flex-col gap-3 rounded-lg border bg-card p-4'
    >
      <div className='flex flex-col gap-0.5'>
        <h3
          id={`${baseId}-title`}
          className='flex items-center gap-2 text-sm font-medium'
        >
          <PencilIcon className='size-4 text-muted-foreground' aria-hidden />
          {t('accountingPayment.afterApproval.title')}
        </h3>
        <p className='text-xs text-muted-foreground'>
          {t('accountingPayment.afterApproval.hint')}
        </p>
      </div>
      <div className='grid gap-3 sm:grid-cols-2'>
        {fields.map((field) => {
          const name = label(field.key);
          const value = current(field);
          return (
            <div key={field.key} className='flex min-w-0 flex-col gap-1'>
              {field.kind === 'switch' ? (
                <SwitchFilter
                  label={name}
                  checked={Boolean(value)}
                  onChange={(next) => set(field.key, next)}
                />
              ) : (
                <>
                  <span className='text-xs text-muted-foreground'>{name}</span>
                  {field.kind === 'text' ? (
                    // A name can be long (a party's full name): the box grows with it instead of cutting it at the edge.
                    <Textarea
                      aria-label={name}
                      rows={1}
                      className='min-h-9 resize-none py-1.5 break-words pointer-coarse:min-h-11'
                      value={String(value)}
                      onChange={(event) =>
                        set(field.key, event.target.value.replace(/\n/g, ' '))
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.preventDefault();
                      }}
                    />
                  ) : field.kind === 'date' ? (
                    <DatePicker
                      label={name}
                      placeholder={t('datePicker.placeholder')}
                      value={String(value)}
                      onChange={(next) => set(field.key, next)}
                    />
                  ) : (
                    <PickField
                      label={name}
                      noun={name}
                      source={
                        field.kind === 'costCenter'
                          ? 'accounting/options/costCenter'
                          : 'accounting/options/account'
                      }
                      value={String(value)}
                      className='w-full'
                      onChange={(next) => set(field.key, next)}
                      icon={Landmark}
                      emptyText={t('accountingPayment.afterApproval.none')}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      {rows.map((table) =>
        table.rows.length ? (
          <div
            key={table.table}
            data-slot='after-approval-rows'
            className='flex flex-col gap-1.5'
          >
            <h4 className='text-xs font-medium text-muted-foreground'>
              {table.title}
            </h4>
            {/* A compact table: the name, then a one-line box per column. Under 34rem a row stacks its boxes. */}
            <div
              role='table'
              aria-label={table.title}
              className='overflow-hidden rounded-lg border'
              style={{ '--cols': table.columns.length } as CSSProperties}
            >
              <div
                role='row'
                className='hidden bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground @min-[34rem]/after:grid @min-[34rem]/after:grid-cols-[minmax(0,1fr)_repeat(var(--cols),minmax(0,1.2fr))] @min-[34rem]/after:gap-3'
              >
                <span role='columnheader'>{table.title}</span>
                {table.columns.map((column) => (
                  <span key={column.key} role='columnheader'>
                    {column.label}
                  </span>
                ))}
              </div>
              {table.rows.map((row) => (
                <div
                  key={row.id}
                  role='row'
                  className='grid gap-2 border-t px-3 py-2 first:border-t-0 @min-[34rem]/after:grid-cols-[minmax(0,1fr)_repeat(var(--cols),minmax(0,1.2fr))] @min-[34rem]/after:items-center @min-[34rem]/after:gap-3 @min-[34rem]/after:first:border-t'
                >
                  <span
                    role='cell'
                    title={row.name}
                    className='min-w-0 text-sm font-medium break-words'
                  >
                    {row.name}
                  </span>
                  {table.columns.map((column) => (
                    <div
                      key={column.key}
                      role='cell'
                      className='flex min-w-0 flex-col gap-1'
                    >
                      <span className='text-xs text-muted-foreground @min-[34rem]/after:sr-only'>
                        {column.label}
                      </span>
                      <PickField
                        label={`${row.name}: ${column.label}`}
                        noun={column.label}
                        source={
                          column.kind === 'costCenter'
                            ? 'accounting/options/costCenter'
                            : 'accounting/options/account'
                        }
                        value={cellValue(table, row, column.key)}
                        className='w-full'
                        clamp={1}
                        onChange={(next) =>
                          setCells((held) => ({
                            ...held,
                            [cellKey(table.table, row.id, column.key)]: next,
                          }))
                        }
                        icon={Landmark}
                        emptyText={t('accountingPayment.afterApproval.none')}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : null,
      )}
      {problem ? (
        <p role='alert' className='text-sm text-destructive'>
          {problem}
        </p>
      ) : null}
      <div className='flex justify-end gap-2'>
        <Button
          type='button'
          variant='ghost'
          disabled={saving}
          onClick={() => {
            setDraft({});
            setCells({});
            setProblem('');
            setOpen(false);
          }}
        >
          {t('accountingPayment.afterApproval.close')}
        </Button>
        <Button
          type='button'
          disabled={(!changed.length && !movedRows.length) || saving}
          onClick={() => void save()}
        >
          {t('accountingPayment.afterApproval.save')}
        </Button>
      </div>
    </section>
  );
}
