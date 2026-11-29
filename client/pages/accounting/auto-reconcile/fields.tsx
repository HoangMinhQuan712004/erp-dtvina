import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Pause, Play, UserRound } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocFold,
  DocGrid,
  DocLines,
  DocSection,
  DocumentFrame,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { StatusBadge } from '#components/status-badge';
import { TaskProgress } from '#components/task-progress';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { announceDataChange } from '#hooks/use-data-changes';
import { useLatest } from '#hooks/use-latest';
import { useListData } from '#hooks/use-list-data';

import { formatAmount } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { useWhileRunning } from '../doc-screen/use-run.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { PARTY_SOURCE, type PartyType } from '../reports/model.js';
import {
  AUTO_KEY,
  AUTO_ROOT,
  AUTO_TONES,
  canPause,
  canStart,
  isLive,
  showsProgress,
  taskStatusOf,
  type Allocation,
  type Progress,
} from './model.js';

/**
 * The form of a process payment reconciliation in the order of process_payment_reconciliation.json: the party and its account
 * (picking the party fills the account, as the form's `party` event does), the filters (invoice dates, payment dates, cost centre,
 * bank or cash account, the advance account), then, once approved, the job: the progress read from the server, "Bắt đầu / Tiếp tục"
 * and "Tạm dừng", and the log of the pairs it matched. The status is the server's, read while the job runs; nothing is guessed.
 */
export function AutoReconcileFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    record,
    recordId,
    onReload,
    refs,
  } = props;
  const editing = Boolean(onChange);
  // The type's update right, not the record's: an approved record is no longer editable, but the notice can still be sent and marked.
  const canUpdate = useDocumentCan(AUTO_KEY, 'update').can;
  const cells = useScreenCells({
    typeKey: AUTO_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const partyType = (values.partyType || 'customer') as PartyType;
  const latest = useLatest(draft);
  const [partyOption, setPartyOption] = useState<CatalogOption>();

  /** `party`: the party's own receivable or payable account fills the account cell, as the form's event does. */
  async function pickParty(id: string | null, option?: CatalogOption): Promise<void> {
    setPartyOption(option);
    const base = latest();
    onChange?.({
      ...base,
      values: {
        ...base.values,
        party: id ?? '',
        receivablePayableAccount: '',
        defaultAdvanceAccount: '',
      },
    });
    if (!id) return;
    try {
      const found = await api.request<{
        data: { lines?: { accounts?: { account?: string }[] } };
      }>({ path: `documents/${partyType}/records/${encodeURIComponent(id)}` });
      let own = found.data.lines?.accounts?.[0]?.account;
      if (!own) {
        const company = await api.request<{ data: Record<string, string | null> }>({
          path: 'accounting/company',
        });
        own =
          company.data[
            partyType === 'customer'
              ? 'defaultReceivableAccount'
              : 'defaultPayableAccount'
          ] ?? undefined;
      }
      if (own) {
        const next = latest();
        if (next.values.party === id)
          onChange?.({
            ...next,
            values: { ...next.values, receivablePayableAccount: own },
          });
      }
    } catch {
      // The party's account could not be read: the person picks it.
    }
  }

  const documentStatus = textOf(record?.status, 'draft');
  const status = textOf(record?.reconciliationStatus ?? values.reconciliationStatus, 'draft');
  const approved = documentStatus === 'approved';
  const saved = Boolean(recordId);

  // ---- The job: its progress and its log, read from the server.
  const settings = useListData<{ data: { autoReconcilePayments?: boolean } }>(
    approved ? 'accounting/settings' : 'documents',
    { active: approved },
  );
  const enabled = settings.data?.data.autoReconcilePayments;
  // The party is polymorphic (customer, supplier, employee), so the record's refs do not name it: read its name once.
  const showParty = Boolean(values.party) && (!editing || saved);
  const partyRead = useListData<{ data: { name?: string } }>(
    showParty ? `documents/${partyType}/records/${encodeURIComponent(values.party ?? '')}` : 'documents',
    { active: showParty },
  );
  const jobPath = recordId ? `${AUTO_ROOT}/${encodeURIComponent(recordId)}` : '';
  const progressRead = useListData<{ data: Progress }>(`${jobPath}/progress`, {
    active: approved && saved,
  });
  const logRead = useListData<{
    data: { allocations: readonly Record<string, unknown>[] };
  }>(`${jobPath}/log`, { active: approved && saved });
  const progress = progressRead.data?.data;
  const allocations: readonly Allocation[] = (
    logRead.data?.data.allocations ?? []
  ).map((row) => ({
    id: textOf(row.id),
    referenceType: textOf(row.referenceType),
    referenceName: textOf(row.referenceName),
    invoiceType: textOf(row.invoiceType),
    invoiceNumber: textOf(row.invoiceNumber),
    allocatedAmount: textOf(row.allocatedAmount),
    reconciled: row.reconciled === true,
    lastError: textOf(row.lastError),
  }));
  const [busy, setBusy] = useState<'start' | 'pause'>();
  const live = isLive(progress?.status ?? status);
  const { reload: reloadProgress } = progressRead;
  const { reload: reloadLog } = logRead;
  const readJob = useCallback(async (): Promise<void> => {
    reloadProgress();
    reloadLog();
  }, [reloadLog, reloadProgress]);
  useWhileRunning(live, () => {
    void readJob();
    onReload?.();
  });
  async function act(action: 'start' | 'pause'): Promise<void> {
    if (!recordId) return;
    setBusy(action);
    try {
      await api.request({
        path: `${AUTO_ROOT}/${encodeURIComponent(recordId)}/${action}`,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      toaster.show({
        type: 'success',
        title: t(`accounting.autoReconcileScreen.job.${action}Done`),
      });
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: t('accounting.autoReconcileScreen.job.failed'),
        }),
      });
    } finally {
      announceDataChange({ scopes: [`documents/${AUTO_KEY}`] });
      onReload?.();
      await readJob();
      setBusy(undefined);
    }
  }

  const shown = progress?.status ?? status;
  const processed = progress?.processed ?? 0;
  const total = progress?.total ?? 0;
  const money = (value: string): string => formatAmount(value || '0', i18n.language);
  const paymentIds = allocations.map((row) => row.referenceName);
  const numbers = usePaymentNumbers(paymentIds);

  const jobCard =
    saved && approved && record ? (
      <div data-slot='auto-progress' data-status={shown} className='grid min-w-0 gap-3'>
        {enabled === false ? (
          <p
            data-slot='auto-disabled'
            className='rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground'
          >
            {t('accounting.autoReconcileScreen.disabled')}{' '}
            <Link
              className='font-medium text-primary hover:underline'
              to='/settings/accounting/settings'
            >
              {t('accounting.autoReconcileScreen.openSettings')}
            </Link>
          </p>
        ) : null}
        <div className='flex flex-wrap items-center gap-2'>
          <StatusBadge tone={AUTO_TONES[shown] ?? 'neutral'}>
            {t(`accounting.processPaymentReconciliation.options.reconciliationStatus.${shown}`, {
              defaultValue: shown,
            })}
          </StatusBadge>
          <span className='flex-1' />
          {canStart(documentStatus, shown) && canUpdate ? (
            <Button
              size='sm'
              className='pointer-coarse:min-h-11'
              disabled={busy !== undefined || enabled === false}
              onClick={() => void act('start')}
              data-action='auto-start'
            >
              {busy === 'start' ? (
                <Spinner data-icon='inline-start' />
              ) : (
                <Play aria-hidden data-icon='inline-start' />
              )}
              {t('accounting.autoReconcileScreen.job.start')}
            </Button>
          ) : null}
          {canPause(documentStatus, shown) && canUpdate ? (
            <Button
              size='sm'
              variant='outline'
              className='pointer-coarse:min-h-11'
              disabled={busy !== undefined}
              onClick={() => void act('pause')}
              data-action='auto-pause'
            >
              {busy === 'pause' ? (
                <Spinner data-icon='inline-start' />
              ) : (
                <Pause aria-hidden data-icon='inline-start' />
              )}
              {t('accounting.autoReconcileScreen.job.pause')}
            </Button>
          ) : null}
        </div>
        {showsProgress(shown) || shown === 'queued' ? (
          <TaskProgress
            status={taskStatusOf(shown)}
            label={t('accounting.autoReconcileScreen.job.title')}
            statusLabel={t(`accounting.autoReconcileScreen.job.state.${shown}`, {
              defaultValue: shown,
            })}
            processed={processed}
            total={total}
            continuesInBackground={shown === 'running'}
            message={
              progress?.errorLog ? (
                <span className='max-h-40 overflow-auto break-words whitespace-pre-wrap'>
                  {progress.errorLog}
                </span>
              ) : undefined
            }
          />
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('accounting.autoReconcileScreen.job.waiting')}
          </p>
        )}
      </div>
    ) : null;

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => ({
    field: path,
    label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
  }));

  // ---- The head.
  const partyTypeCell = (
    <DocField
      name='partyType'
      label={cells.label('partyType')}
      required={editing}
      error={problems.partyType}
      span={1}
      htmlFor={fieldId(idPrefix, 'partyType')}
    >
      {editing && !saved ? (
        <ChoiceField
          id={fieldId(idPrefix, 'partyType')}
          label={cells.label('partyType')}
          value={values.partyType ?? ''}
          options={['customer', 'supplier'].map((type) => ({
            value: type,
            label: t(`accounting.processPaymentReconciliation.options.partyType.${type}`),
          }))}
          invalid={Boolean(problems.partyType)}
          onChange={(next) => {
            setPartyOption(undefined);
            onChange?.({
              ...draft,
              values: {
                ...values,
                partyType: next,
                party: '',
                receivablePayableAccount: '',
                defaultAdvanceAccount: '',
              },
            });
          }}
        />
      ) : (
        <p className='min-h-8 text-sm leading-8'>
          {values.partyType
            ? t(`accounting.processPaymentReconciliation.options.partyType.${values.partyType}`)
            : '—'}
        </p>
      )}
    </DocField>
  );
  const partyCell = (
    <DocField
      name='party'
      label={cells.label('party')}
      required={editing}
      error={problems.party}
      span={2}
      htmlFor={fieldId(idPrefix, 'party')}
    >
      {editing && !saved ? (
        <CatalogPicker
          key={partyType}
          id={fieldId(idPrefix, 'party')}
          label={cells.label('party')}
          noun={t(`accountingReconciliation.partyNoun.${partyType}`)}
          source={PARTY_SOURCE[partyType]}
          value={values.party || null}
          selected={partyOption}
          onChange={(next, option) => void pickParty(next, option)}
          icon={UserRound}
          tone='green'
          invalid={Boolean(problems.party)}
          emptyText={t(`accountingReconciliation.chooseParty.${partyType}`)}
        />
      ) : (
        <p className='min-h-8 text-sm leading-8 break-words'>
          {refs?.[partyType]?.[values.party ?? '']?.name ?? partyRead.data?.data.name ?? (values.party ? '' : '—')}
        </p>
      )}
    </DocField>
  );

  const filterFilled = [
    'fromInvoiceDate',
    'toInvoiceDate',
    'fromPaymentDate',
    'toPaymentDate',
    'costCenter',
    'bankCashAccount',
    'defaultAdvanceAccount',
  ].some((name) => values[name]);

  const columns: DocLineColumn[] = [
    { key: 'payment', header: t('accounting.autoReconcileScreen.col.payment'), role: 'name' },
    { key: 'invoice', header: t('accounting.autoReconcileScreen.col.invoice'), role: 'text' },
    { key: 'amount', header: t('accounting.autoReconcileScreen.col.amount'), role: 'amount' },
    { key: 'state', header: t('accounting.autoReconcileScreen.col.state'), role: 'text', width: '9rem' },
  ];
  const log =
    saved && approved && allocations.length ? (
      <div className='grid min-w-0 gap-2' data-slot='auto-log'>
        <DocSection
          title={t('accounting.autoReconcileScreen.log')}
          count={allocations.length}
        >
          <DocLines<Allocation>
            mode='view'
            rows={allocations}
            columns={columns}
            rowLabel={(row) => numbers[row.referenceName] ?? row.referenceName}
            renderExpansion={(row) =>
              row.lastError ? (
                <pre className='col-span-full max-h-48 overflow-auto rounded-lg bg-card p-3 text-xs break-words whitespace-pre-wrap'>
                  {row.lastError}
                </pre>
              ) : null
            }
            renderCell={(row, column) => {
              if (column.key === 'payment')
                return (
                  <span className='min-w-0 font-medium break-words'>
                    {numbers[row.referenceName] ?? row.referenceName}
                  </span>
                );
              if (column.key === 'invoice')
                return <span className='break-words'>{row.invoiceNumber}</span>;
              if (column.key === 'amount')
                return <span className='tabular-nums'>{money(row.allocatedAmount)}</span>;
              return (
                <StatusBadge
                  size='sm'
                  tone={row.reconciled ? 'success' : row.lastError ? 'danger' : 'neutral'}
                >
                  {t(
                    row.reconciled
                      ? 'accounting.autoReconcileScreen.row.done'
                      : row.lastError
                        ? 'accounting.autoReconcileScreen.row.failed'
                        : 'accounting.autoReconcileScreen.row.waiting',
                  )}
                </StatusBadge>
              );
            }}
          />
        </DocSection>
      </div>
    ) : undefined;

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          {jobCard}
          <DocGrid>
            {partyTypeCell}
            {partyCell}
            {cells.head('receivablePayableAccount', { span: 4, required: true })}
          </DocGrid>
          <DocFold
            title={t('accounting.autoReconcileScreen.filters')}
            summary={filterFilled ? t('accounting.autoReconcileScreen.filtersFilled') : undefined}
            defaultOpen={filterFilled}
            view={!editing}
            empty={!filterFilled}
          >
            <DocGrid>
              {cells.head('fromInvoiceDate', { span: 2 })}
              {cells.head('toInvoiceDate', { span: 2 })}
              {cells.head('fromPaymentDate', { span: 2 })}
              {cells.head('toPaymentDate', { span: 2 })}
              {cells.head('costCenter', { span: 2 })}
              {cells.head('bankCashAccount', { span: 2 })}
              {values.party ? cells.head('defaultAdvanceAccount', { span: 4 }) : null}
            </DocGrid>
          </DocFold>
        </div>
      }
      lines={log}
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
              label: t('accounting.autoReconcileScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.autoReconcileScreen.saveApprove'),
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

/** The numbers of the payment entries a log names by id. */
function usePaymentNumbers(ids: readonly string[]): Readonly<Record<string, string>> {
  const api = useApiClient();
  const [found, setFound] = useState<Readonly<Record<string, string>>>({});
  const wanted = [...new Set(ids)].filter((id) => id && found[id] === undefined).sort().join(',');
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    void Promise.all(
      wanted.split(',').map((id) =>
        api
          .request<{ data: Record<string, unknown> }>({
            path: `documents/paymentEntry/records/${encodeURIComponent(id)}`,
          })
          .then(({ data }) => [id, textOf(data.number) || id] as const)
          .catch(() => [id, id] as const),
      ),
    ).then((pairs) => {
      if (live) setFound((held) => ({ ...held, ...Object.fromEntries(pairs) }));
    });
    return () => {
      live = false;
    };
  }, [api, wanted]);
  return found;
}
