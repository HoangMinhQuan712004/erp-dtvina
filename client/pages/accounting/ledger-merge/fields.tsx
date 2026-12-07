import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, Play, RotateCcw } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import {
  DocField,
  DocLines,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { ReadRow } from '#components/record-frame/groups';
import { ConfirmDialog } from '#components/overlay';
import { StatusBadge } from '#components/status-badge';
import { TaskProgress } from '#components/task-progress';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';

import type { LineDraft } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { catalogModule } from '../../catalogs/modules.js';
import { fieldId } from '../../catalogs/noun.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { useRunJob, useWhileRunning } from '../doc-screen/use-run.js';
import { MERGE_KEY, MERGE_LINES, ROOT_TYPES } from './config.js';
import {
  mergeErrorText,
  mergeAction,
  mergeCounts,
  mergeTaskStatus,
  rowQuery,
} from './model.js';
import { textOf } from '../doc-screen/text.js';

let made = 0;
const blankRow = (): LineDraft => {
  made += 1;
  return { key: `new-merge-${made}`, values: {} };
};

/** An option of the account list as the server sends it: the picker's own fields plus the group flag and the account type. */
interface AccountOption extends CatalogOption {
  readonly isGroup?: boolean;
  readonly accountType?: string | null;
}

/**
 * The head and the table of a ledger merge, in the order of ledger_merge.json: the root type first, then the account that stays
 * (its cell lists only accounts of that root type; changing the root type empties it and the table), what the account says about
 * itself, and the accounts folded into it. The rows' cell lists only what the server accepts (same group flag, same root type, a
 * ledger account of the same type, not one already chosen). A saved merge keeps its target; it shows the progress and the button
 * that starts it or tries it again, after a question that says it cannot be undone.
 */
export function LedgerMergeFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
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
    recordId,
  } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: MERGE_KEY,
    description,
    draft,
    onChange,
    problems,
    refs: props.refs,
    idPrefix,
  });
  const saved = Boolean(recordId);
  const values = draft.values;
  const rows = draft.lines[MERGE_LINES] ?? [];
  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const rootLabel = (value: string): string =>
    t(`catalogs.options.rootType.${value}`, { defaultValue: value });
  const setRows = (next: readonly LineDraft[]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, [MERGE_LINES]: next } });

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${byName.has(path) ? label(path) : t('accounting.ledgerMergeScreen.accounts')}: ${message}`,
    }),
  );

  // ---- The state and the run.
  const status = textOf(record?.status, 'pending');
  const started = Boolean(record?.mergeStartedAt);
  const counts = mergeCounts(rows);
  const action = mergeAction(status, started);
  const running = status === 'pending' && started;
  useWhileRunning(running, () => onReload?.());
  const { run, busy } = useRunJob({
    path: `accounting/ledgerMerges/${encodeURIComponent(recordId ?? '')}/start`,
    scope: `documents/${MERGE_KEY}`,
    onDone: () => onReload?.(),
    failedKey: 'accounting.ledgerMergeScreen.progress.startFailed',
  });
  const [asking, setAsking] = useState(false);
  const stateKey = running
    ? 'running'
    : status === 'pending'
      ? 'waiting'
      : status;
  const progress =
    saved && record ? (
      <div
        data-slot='merge-progress'
        data-status={status}
        className='grid min-w-0 gap-3'
      >
        <TaskProgress
          status={mergeTaskStatus(status, started)}
          label={t('accounting.ledgerMergeScreen.progress.title')}
          statusLabel={t(`accounting.ledgerMergeScreen.progress.${stateKey}`)}
          processed={counts.merged}
          total={counts.total}
          continuesInBackground={running}
          statusAction={
            action && canChange ? (
              <Button
                size='sm'
                className='pointer-coarse:min-h-11'
                disabled={busy || (editing && Boolean(bar?.edited))}
                onClick={() => setAsking(true)}
                data-action='start-merge'
              >
                {busy ? (
                  <Spinner data-icon='inline-start' />
                ) : action === 'retry' ? (
                  <RotateCcw aria-hidden data-icon='inline-start' />
                ) : (
                  <Play aria-hidden data-icon='inline-start' />
                )}
                {t(
                  action === 'retry'
                    ? 'accounting.ledgerMergeScreen.progress.retry'
                    : 'accounting.ledgerMergeScreen.progress.start',
                )}
              </Button>
            ) : undefined
          }
          message={
            status === 'partialSuccess' || status === 'error' ? (
              <span>
                {t('accounting.ledgerMergeScreen.progress.summary', {
                  merged: counts.merged,
                  total: counts.total,
                })}
              </span>
            ) : undefined
          }
        />
        <ConfirmDialog
          open={asking}
          onClose={() => setAsking(false)}
          tone='danger'
          eyebrow={t('accounting.ledgerMergeScreen.confirm.eyebrow')}
          title={t('accounting.ledgerMergeScreen.confirm.title', {
            count: counts.total - counts.merged,
            account: values.accountName ?? '',
          })}
          description={t('accounting.ledgerMergeScreen.confirm.description')}
          note={t('accounting.ledgerMergeScreen.confirm.note')}
          confirmLabel={t(
            action === 'retry'
              ? 'accounting.ledgerMergeScreen.progress.retry'
              : 'accounting.ledgerMergeScreen.confirm.confirm',
          )}
          busy={busy}
          onConfirm={() => {
            setAsking(false);
            void run();
          }}
        />
      </div>
    ) : null;

  // ---- The head.
  const rootTypeCell = (
    <DocField
      name='rootType'
      label={t('accounting.ledgerMergeScreen.rootType')}
      required
      error={problems.rootType}
      htmlFor={fieldId(idPrefix, 'rootType')}
    >
      {editing && !saved ? (
        <ChoiceField
          id={fieldId(idPrefix, 'rootType')}
          label={t('accounting.ledgerMergeScreen.rootType')}
          value={values.rootType ?? ''}
          options={ROOT_TYPES.map((type) => ({
            value: type,
            label: rootLabel(type),
          }))}
          invalid={Boolean(problems.rootType)}
          // `root_type`: another type empties the account and the table.
          onChange={(next) =>
            onChange?.({
              ...draft,
              values: {
                ...values,
                rootType: next,
                account: '',
                accountName: '',
                isGroup: '',
                accountType: '',
              },
              lines: { ...draft.lines, [MERGE_LINES]: [] },
            })
          }
        />
      ) : (
        <p className='min-h-8 text-sm leading-8'>
          {values.rootType ? rootLabel(values.rootType) : '—'}
        </p>
      )}
    </DocField>
  );
  const accountCell = (
    <DocField
      name='account'
      label={t('accounting.ledgerMergeScreen.targetAccount')}
      required
      error={problems.account}
      span={2}
      htmlFor={fieldId(idPrefix, 'account')}
    >
      {editing && !saved ? (
        <CatalogPicker
          // Another root type is another list.
          key={values.rootType}
          id={fieldId(idPrefix, 'account')}
          label={t('accounting.ledgerMergeScreen.targetAccount')}
          noun={t('accounting.ledgerMergeScreen.accountNoun')}
          source='accounting/ledgerMerges/accountChoices'
          query={{ rootType: values.rootType ?? '' }}
          value={values.account || null}
          disabled={!values.rootType}
          icon={BookOpenText}
          tone={catalogModule('accounting').tone}
          invalid={Boolean(problems.account)}
          filterNote={
            values.rootType
              ? t('accounting.ledgerMergeScreen.targetNote', {
                  root: rootLabel(values.rootType),
                })
              : undefined
          }
          onChange={(next, option) => {
            const picked: AccountOption | undefined = option;
            // The target's own words fill the cells that follow it (`account_name`, `is_group`, `account_type`) and the table
            // starts over: its accounts were chosen for the old target.
            onChange?.({
              ...draft,
              values: {
                ...values,
                account: next ?? '',
                accountName: picked?.name ?? '',
                isGroup: picked?.isGroup ? 'true' : 'false',
                accountType: picked?.accountType ?? '',
              },
              lines: { ...draft.lines, [MERGE_LINES]: [] },
            });
          }}
        />
      ) : (
        <p className='min-h-8 text-sm leading-8 break-words'>
          {values.accountName || '—'}
        </p>
      )}
    </DocField>
  );
  const about: DocMetaItem[] = values.account
    ? [
        {
          key: 'isGroup',
          label: t('accounting.ledgerMergeScreen.kind'),
          value: t(
            values.isGroup === 'true'
              ? 'accounting.ledgerMergeScreen.kindGroup'
              : 'accounting.ledgerMergeScreen.kindLedger',
          ),
        },
        ...(values.isGroup !== 'true' && values.accountType
          ? [
              {
                key: 'accountType',
                label: label('accountType'),
                value: t(`catalogs.options.accountType.${values.accountType}`, {
                  defaultValue: values.accountType,
                }),
              },
            ]
          : []),
      ]
    : [];

  // ---- The table.
  const columns: DocLineColumn[] = [
    {
      key: 'account',
      header: t('accounting.ledgerMergeScreen.mergeAccount'),
      role: 'name',
    },
    ...(saved
      ? [
          {
            key: 'state',
            header: t('accounting.ledgerMergeScreen.state'),
            role: 'text' as const,
            width: '9rem',
          },
        ]
      : []),
  ];
  const targetChosen = Boolean(values.account);
  const rowErrors = Object.fromEntries(
    rows.flatMap((row, index) => {
      const message = problems[`lines.${MERGE_LINES}.${index}.account`];
      return message ? [[row.key, message]] : [];
    }),
  );
  const table = (
    <DocLines<LineDraft & { readonly id: string }>
      mode={editing ? 'edit' : 'view'}
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      addLabel={t('accounting.ledgerMergeScreen.add')}
      onAdd={
        editing && targetChosen
          ? () => setRows([...rows, blankRow()])
          : undefined
      }
      addBlockedReason={
        editing && !targetChosen
          ? t('accounting.ledgerMergeScreen.pickTargetFirst')
          : undefined
      }
      onRemove={
        editing
          ? (row) =>
              row.values.merged === 'true'
                ? undefined
                : setRows(rows.filter((item) => item.key !== row.key))
          : undefined
      }
      rowLabel={(_row, index) =>
        t('accounting.ledgerMergeScreen.row', { row: index + 1 })
      }
      rowErrors={rowErrors}
      // A failed row keeps its reason whether or not the record is open for editing: a failed run reopens in edit mode ("sửa rồi
      // thử lại"), and the reason is what tells the user what to fix.
      renderDetails={(row) =>
        row.values.error
          ? [
              {
                key: 'error',
                label: '',
                kind: 'error',
                value: mergeErrorText(row.values.error, t),
              },
            ]
          : null
      }
      renderCell={(row, column) => {
        const value = row.values;
        if (column.key === 'account') {
          const merged = value.merged === 'true';
          if (!editing || merged)
            return (
              <span className='min-w-0 font-medium break-words'>
                {value.accountName || value.account}
              </span>
            );
          const query = rowQuery(values, rows, row.key);
          return (
            <CatalogPicker
              key={`${values.account}|${row.key}`}
              id={fieldId(idPrefix, `${row.key}-account`)}
              label={t('accounting.ledgerMergeScreen.mergeAccount')}
              noun={t('accounting.ledgerMergeScreen.accountNoun')}
              source='accounting/ledgerMerges/accountChoices'
              query={query}
              value={value.account || null}
              selected={
                value.account && value.accountName
                  ? {
                      code: value.account,
                      name: value.accountName,
                      active: true,
                      number: value.accountNumber || null,
                    }
                  : undefined
              }
              disabled={!query}
              bare
              icon={BookOpenText}
              tone={catalogModule('accounting').tone}
              invalid={Boolean(rowErrors[row.key])}
              filterNote={t('accounting.ledgerMergeScreen.rowNote')}
              onChange={(next, option) =>
                setRows(
                  rows.map((item) =>
                    item.key === row.key
                      ? {
                          ...item,
                          values: {
                            account: next ?? '',
                            accountName: option?.name ?? '',
                            accountNumber: option?.number ?? '',
                          },
                        }
                      : item,
                  ),
                )
              }
            />
          );
        }
        const merged = value.merged === 'true';
        const failed = !merged && Boolean((value.error ?? '').trim());
        const key = merged ? 'merged' : failed ? 'failed' : 'pending';
        return (
          <StatusBadge
            size='sm'
            tone={merged ? 'success' : failed ? 'danger' : 'neutral'}
          >
            {t(`accounting.ledgerMergeScreen.rowState.${key}`)}
          </StatusBadge>
        );
      }}
    />
  );

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.ledgerMergeScreen.save')}
      bar={bar}
      head={
        progress ? (
          <div className='px-4 @min-[40rem]/doc:px-6'>{progress}</div>
        ) : undefined
      }
      band={[
        {
          name: 'rootType',
          label: t('accounting.ledgerMergeScreen.rootType'),
          text: values.rootType ? rootLabel(values.rootType) : '',
          node: rootTypeCell,
        },
        {
          name: 'account',
          label: t('accounting.ledgerMergeScreen.targetAccount'),
          text: values.accountName,
          node: accountCell,
        },
      ]}
      groups={[
        {
          key: 'about',
          title: t('accounting.ledgerMergeScreen.about'),
          filled: about.length > 0,
          node: (
            <>
              {about.map((item) => (
                <ReadRow key={item.key} name={item.key} label={item.label}>
                  {item.value}
                </ReadRow>
              ))}
            </>
          ),
        },
      ]}
      lines={<div data-slot='merge-lines'>{table}</div>}
    />
  );
}
