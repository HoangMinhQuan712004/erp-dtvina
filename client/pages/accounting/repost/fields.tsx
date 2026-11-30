import { useTranslation } from '@nocobase/i18n/client';
import { FileText, Play, RotateCcw } from 'lucide-react';
import type { ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocGrid,
  DocLines,
  DocSection,
  DocSwitchField,
  DocumentFrame,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { StatusBadge } from '#components/status-badge';
import { TaskProgress } from '#components/task-progress';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { useListData } from '#hooks/use-list-data';

import type { LineDraft } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { catalogModule } from '../../catalogs/modules.js';
import { fieldId } from '../../catalogs/noun.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { useRunJob, useWhileRunning } from '../doc-screen/use-run.js';
import { useVoucherTypeTitle } from './type-title.js';
import { MAX_VOUCHERS, type RepostKind } from './config.js';
import {
  canStartRepost,
  isRetry,
  rowCounts,
  taskStatusOf,
} from './model.js';
import { textOf } from '../doc-screen/text.js';

interface RepostTypes {
  readonly postable: readonly string[];
  readonly allowed: readonly string[];
}

const ROW_TONE: Readonly<
  Record<string, 'neutral' | 'info' | 'success' | 'danger'>
> = {
  pending: 'neutral',
  running: 'info',
  reposted: 'success',
  skipped: 'neutral',
  failed: 'danger',
};

let made = 0;
const blankRow = (voucherType: string): LineDraft => {
  made += 1;
  return { key: `new-repost-${made}`, values: { voucherType } };
};

/**
 * The head and the table of a repost (repost_accounting_ledger.json and repost_payment_ledger.json, in their order). Every
 * cell is typed while the document is a draft and read after; an approved one shows what the run is doing (the progress, the run
 * button) and the state of each voucher.
 */
export function RepostFields({
  kind,
  ...props
}: ScreenFieldsProps & { readonly kind: RepostKind }): ReactElement {
  const { t } = useTranslation();
  const typeTitle = useVoucherTypeTitle();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    record,
    onReload,
    canChange,
  } = props;
  const editing = Boolean(onChange);
  const payment = kind.kind === 'payment';
  const values = draft.values;
  const rows = draft.lines[kind.lines] ?? [];
  const types = useListData<{ data: RepostTypes }>(
    editing ? 'accounting/repost/types' : 'documents',
    { active: editing },
  );
  const allowed = types.data?.data.allowed ?? [];
  const byName = new Map(description.fields.map((field) => [field.name, field]));
  // `voucher_type` of Repost Payment Ledger is optional: blank means every type of voucher (`get_vouchers`).
  const headerTypes = (byName.get('voucherType')?.options ?? []).map((option) => ({
    value: option.value,
    label: t(option.title),
  }));
  const line = description.lines.find((item) => item.key === kind.lines);
  const lineField = (name: string) =>
    line?.fields.find((field) => field.name === name);
  const manual = !payment || values.addManually === 'true';
  const rowType = payment ? (values.voucherType ?? '') : undefined;

  const set = (name: string, value: string): void => {
    if (!onChange) return;
    const next = { ...values, [name]: value };
    // Another type of voucher: the rows named under the old one mean nothing.
    const clear = payment && name === 'voucherType';
    onChange({
      ...draft,
      values: next,
      lines: clear ? { ...draft.lines, [kind.lines]: [] } : draft.lines,
    });
  };
  const setRows = (next: readonly LineDraft[]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, [kind.lines]: next } });

  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => ({
    field: path,
    label: `${byName.has(path) ? label(path) : t(`accounting.${kind.key}.lines.${kind.lines}`)}: ${message}`,
  }));

  const repostStatus = textOf(record?.repostStatus);
  const documentStatus = textOf(record?.status, 'draft');
  const approved = documentStatus === 'approved' || documentStatus === 'cancelled';
  const counts = rowCounts(rows);

  const head = (
    <DocGrid>
      {payment ? (
        <>
          <DocField
            name='postingDate'
            label={label('postingDate')}
            required
            error={problems.postingDate}
            htmlFor={fieldId(idPrefix, 'postingDate')}
          >
            {editing ? (
              <DatePicker
                id={fieldId(idPrefix, 'postingDate')}
                label={label('postingDate')}
                value={values.postingDate ?? ''}
                placeholder={t('datePicker.placeholder')}
                onChange={(next) => set('postingDate', next)}
              />
            ) : (
              <p className='min-h-8 text-sm leading-8'>{values.postingDate || '—'}</p>
            )}
          </DocField>
          <DocField
            name='voucherType'
            label={label('voucherType')}
            error={problems.voucherType}
            span={2}
            htmlFor={fieldId(idPrefix, 'voucherType')}
          >
            {editing ? (
              <ChoiceField
                id={fieldId(idPrefix, 'voucherType')}
                label={label('voucherType')}
                value={values.voucherType ?? ''}
                clearable
                options={headerTypes}
                invalid={Boolean(problems.voucherType)}
                onChange={(next) => set('voucherType', next)}
              />
            ) : (
              <p className='min-h-8 text-sm leading-8'>
                {values.voucherType ? typeTitle(values.voucherType) : '—'}
              </p>
            )}
          </DocField>
          <DocSwitchField
            name='addManually'
            label={label('addManually')}
            checked={values.addManually === 'true'}
            disabled={!editing}
            span={2}
            onCheckedChange={(next) => set('addManually', next ? 'true' : 'false')}
          />
        </>
      ) : (
        <DocSwitchField
          name='deleteCancelledEntries'
          label={label('deleteCancelledEntries')}
          checked={values.deleteCancelledEntries === 'true'}
          disabled={!editing}
          span={4}
          onCheckedChange={(next) =>
            set('deleteCancelledEntries', next ? 'true' : 'false')
          }
        />
      )}
    </DocGrid>
  );

  const columns: DocLineColumn[] = [
    {
      key: 'voucherType',
      header: t(lineField('voucherType')?.title ?? 'accounting.repostScreen.type'),
      role: 'text',
      width: 'minmax(9rem,12rem)',
      cardHidden: payment && editing,
    },
    {
      key: 'voucherNo',
      header: t(lineField('voucherNo')?.title ?? 'accounting.repostScreen.voucher'),
      role: 'name',
    },
    ...(approved
      ? [
          {
            key: 'status',
            header: t(lineField('status')?.title ?? 'accounting.repostScreen.state'),
            role: 'text' as const,
            width: '9rem',
          },
        ]
      : []),
  ];
  const tableRows = rows.map((row) => ({ ...row, id: row.key }));

  const noTypes = editing && !payment && types.data && allowed.length === 0;
  const lines =
    payment && !manual ? (
      <DocSection title={t('accounting.repostScreen.vouchers')} count={rows.length || undefined}>
        <p
          data-slot='repost-auto-note'
          className='rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground'
        >
          {editing
            ? t('accounting.repostScreen.autoNote')
            : t('accounting.repostScreen.autoCount', { count: rows.length })}
        </p>
        {!editing && rows.length ? tableOf() : null}
      </DocSection>
    ) : (
      <DocSection title={t('accounting.repostScreen.vouchers')} count={rows.length}>
        {noTypes ? (
          <p
            data-slot='repost-no-types'
            className='rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground'
          >
            {t('accounting.repostScreen.noTypes')}
          </p>
        ) : (
          tableOf()
        )}
        {editing ? (
          <p className='text-[13px] text-muted-foreground'>
            {t('accounting.repostScreen.max', { max: MAX_VOUCHERS })}
          </p>
        ) : null}
      </DocSection>
    );

  function tableOf(): ReactElement {
    return (
      <DocLines<LineDraft & { readonly id: string }>
        mode={editing ? 'edit' : 'view'}
        rows={tableRows}
        columns={columns}
        addLabel={t('accounting.repostScreen.add')}
        onAdd={
          editing && rows.length < MAX_VOUCHERS
            ? () => setRows([...rows, blankRow(rowType || (payment ? '' : (allowed[0] ?? '')))])
            : undefined
        }
        onRemove={
          editing
            ? (row) => setRows(rows.filter((item) => item.key !== row.key))
            : undefined
        }
        rowLabel={(_row, index) =>
          t('accounting.repostScreen.row', { row: index + 1 })
        }
        rowErrors={Object.fromEntries(
          rows.flatMap((row, index) => {
            const message =
              problems[`lines.${kind.lines}.${index}.voucherNo`] ??
              problems[`lines.${kind.lines}.${index}.voucherType`];
            return message ? [[row.key, message]] : [];
          }),
        )}
        renderExpansion={
          editing
            ? undefined
            : (row) =>
                row.values.traceback ? (
                  <pre
                    data-slot='repost-traceback'
                    className='col-span-full max-h-48 overflow-auto rounded-lg bg-card p-3 text-xs break-words whitespace-pre-wrap'
                  >
                    {row.values.traceback}
                  </pre>
                ) : null
        }
        renderCell={(row, column) => {
          const value = row.values;
          if (column.key === 'voucherType') {
            if (!editing || (payment && rowType))
              return (
                <span className='min-w-0 break-words'>
                  {value.voucherType ? typeTitle(value.voucherType) : ''}
                </span>
              );
            return (
              <ChoiceField
                id={fieldId(idPrefix, `${row.key}-type`)}
                label={t(columns[0]?.header ?? '')}
                value={value.voucherType ?? ''}
                compact
                options={
                  payment
                    ? headerTypes
                    : allowed.map((type) => ({
                        value: type,
                        label: typeTitle(type),
                      }))
                }
                onChange={(next) =>
                  setRows(
                    rows.map((item) =>
                      item.key === row.key
                        ? { ...item, values: { voucherType: next } }
                        : item,
                    ),
                  )
                }
              />
            );
          }
          if (column.key === 'voucherNo') {
            if (!editing)
              return (
                <span className='min-w-0 font-medium break-words'>
                  {value.voucherNumber || value.voucherNo}
                </span>
              );
            return (
              <CatalogPicker
                // A new type is a new list.
                key={value.voucherType}
                id={fieldId(idPrefix, `${row.key}-voucher`)}
                label={t('accounting.repostScreen.voucher')}
                noun={t('accounting.repostScreen.voucherNoun')}
                source='accounting/repost/voucherChoices'
                query={{ type: value.voucherType ?? '' }}
                value={value.voucherNo || null}
                disabled={!value.voucherType}
                bare
                icon={FileText}
                tone={catalogModule('accounting').tone}
                invalid={Boolean(
                  problems[`lines.${kind.lines}.${rows.findIndex((item) => item.key === row.key)}.voucherNo`],
                )}
                onChange={(next) =>
                  setRows(
                    rows.map((item) =>
                      item.key === row.key
                        ? { ...item, values: { ...item.values, voucherNo: next ?? '' } }
                        : item,
                    ),
                  )
                }
              />
            );
          }
          const status = value.status || 'pending';
          return (
            <StatusBadge size='sm' tone={ROW_TONE[status] ?? 'neutral'}>
              {t(`accounting.${kind.key}.options.status.${status}`, {
                defaultValue: status,
              })}
            </StatusBadge>
          );
        }}
      />
    );
  }

  const running = repostStatus === 'inProgress';
  useWhileRunning(running, () => onReload?.());
  const { run, busy } = useRunJob({
    path: `${kind.startPath}/${encodeURIComponent(textOf(record?.id))}/start`,
    scope: `documents/${kind.key}`,
    onDone: () => onReload?.(),
    failedKey: 'accounting.repostScreen.progress.startFailed',
  });
  const statusKey =
    repostStatus === 'partiallyReposted'
      ? 'partial'
      : repostStatus === 'inProgress'
        ? 'running'
        : repostStatus || 'queued';
  const progress =
    approved && record ? (
      <div data-slot='repost-progress' data-status={repostStatus} className='grid min-w-0 gap-3'>
        <TaskProgress
          status={taskStatusOf(repostStatus)}
          label={t('accounting.repostScreen.progress.title')}
          statusLabel={t(`accounting.repostScreen.progress.${statusKey}`)}
          processed={counts.done}
          total={counts.total}
          continuesInBackground={running}
          statusAction={
            canStartRepost(documentStatus, repostStatus) && canChange ? (
              <Button
                size='sm'
                className='pointer-coarse:min-h-11'
                disabled={busy}
                onClick={() => void run()}
                data-action='start-repost'
              >
                {busy ? (
                  <Spinner data-icon='inline-start' />
                ) : isRetry(repostStatus) ? (
                  <RotateCcw aria-hidden data-icon='inline-start' />
                ) : (
                  <Play aria-hidden data-icon='inline-start' />
                )}
                {t(
                  isRetry(repostStatus)
                    ? 'accounting.repostScreen.progress.retry'
                    : 'accounting.repostScreen.progress.run',
                )}
              </Button>
            ) : undefined
          }
          message={
            counts.failed > 0 || record.errorLog || record.repostErrorLog ? (
              <span className='grid gap-1'>
                {counts.failed > 0 ? (
                  <b className='font-semibold'>
                    {t('accounting.repostScreen.progress.rowsFailed', {
                      count: counts.failed,
                    })}
                  </b>
                ) : null}
                {record.errorLog || record.repostErrorLog ? (
                  <span className='max-h-40 overflow-auto break-words whitespace-pre-wrap'>
                    {String(record.errorLog ?? record.repostErrorLog)}
                  </span>
                ) : null}
              </span>
            ) : undefined
          }
        />
      </div>
    ) : null;

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          {progress}
          {head}
          <div className='grid min-w-0 gap-2' data-slot='repost-lines'>
            {lines}
          </div>
        </div>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accounting.repostScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.repostScreen.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}
