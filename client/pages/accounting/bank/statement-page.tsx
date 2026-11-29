import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, FileUp, Landmark } from 'lucide-react';
import { useId, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import { refusalOf, useExcelTask } from '#components/excel/model';
import type { DocumentTypeDescription } from '#components/document-list';
import { FileDrop } from '#components/file-drop';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { useSubmissions } from '#hooks/use-submissions';
import { usePageSearchParams } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { PreviewList, RunStep } from '../../excel/import.js';
import { mappingReady } from './model.js';
import { BANK_SCOPES } from './use-bank-command.js';

/** The 15 values of a column's target (the server's `COLUMN_TARGETS`). */
const TARGETS = [
  'doNotImport',
  'date',
  'withdrawal',
  'deposit',
  'amount',
  'description',
  'reference',
  'transactionType',
  'debitCredit',
  'balance',
  'includedFee',
  'excludedFee',
  'partyName',
  'partyAccountNumber',
  'partyIban',
] as const;
/** The six ways a statement writes an amount (the server's `AMOUNT_FORMATS`); each is read with its own words. */
const AMOUNT_FORMATS = [
  'separateColumns',
  'amountCrDr',
  'amountSigned',
  'typeCrDr',
  'typeDepositWithdrawal',
  'typeCD',
] as const;
/** The day orders statements come in; a format the server detected that is not here is added to the list. */
const DATE_FORMATS = [
  '%d/%m/%Y',
  '%m/%d/%Y',
  '%Y-%m-%d',
  '%d-%m-%Y',
  '%d.%m.%Y',
  '%d/%m/%y',
  '%Y/%m/%d',
  '%d-%b-%Y',
] as const;
/** A `strptime` format as people write a day: `%d/%m/%Y` is dd/mm/yyyy. */
const dateFormatText = (format: string): string =>
  format
    .replace(/%d/gu, 'dd')
    .replace(/%m/gu, 'mm')
    .replace(/%Y/gu, 'yyyy')
    .replace(/%y/gu, 'yy')
    .replace(/%b/gu, 'mmm');

interface Detected {
  readonly headerIndex: number;
  readonly columns: readonly {
    readonly index: number;
    readonly headerText: string;
    readonly mapsTo: string;
  }[];
  readonly dateFormat: string;
  readonly amountFormat: string;
  readonly fromBankMapping: boolean;
}
interface Skipped {
  readonly row: number;
  readonly reason: string;
  readonly date?: string | null;
  readonly description?: string | null;
}
interface Preview {
  readonly log: Record<string, unknown>;
  /** Absent while the file still needs its header row and columns chosen (nothing was previewed yet). */
  readonly task?: { readonly id: string };
  readonly detected: Detected;
  readonly sample: readonly (readonly unknown[])[];
  readonly rowOffset: number;
  readonly skipped: readonly Skipped[];
  readonly conflicts: readonly Record<string, unknown>[];
}
interface LogRow {
  readonly id: string;
  readonly taskId: string | null;
  readonly fileName: string | null;
  readonly numberOfTransactions: number;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly closingBalance: number | null;
  readonly status: string;
  readonly createdAt: string | null;
}

const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

type Step = 'file' | 'preview' | 'run';

/**
 * "Nhập sao kê" (ERPNext's Bank Statement Import): the bank account and the file, then what the server detected (the header row,
 * what each column holds, the date and amount formats; the bank's saved columns first), which the person can change and read again;
 * the lines left out (`skipped`) and the days' transactions the account already holds (`conflicts`); the preview of what will be made;
 * Nhập; the progress; and the history of statements with a link to undo. Written to the same Excel import task as the others.
 */
export function BankStatementPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const confirmSubmission = useSubmission();
  const uploads = useSubmissions();
  const inputId = useId();
  const [params, setParams] = usePageSearchParams();
  const bankAccount = params.get('account') ?? '';
  const [step, setStep] = useState<Step>('file');
  const [file, setFile] = useState<File>();
  const [importDuplicates, setImportDuplicates] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [header, setHeader] = useState(0);
  const [columns, setColumns] = useState<string[]>([]);
  const [dateFormat, setDateFormat] = useState('');
  const [amountFormat, setAmountFormat] = useState('');
  const [taskId, setTaskId] = useState('');
  const [outcome, setOutcome] = useState<'created' | 'updated'>('created');

  const history = useListData<{ data: { rows: LogRow[] } }>(
    bankAccount
      ? `accounting/bank/statements?bankAccount=${encodeURIComponent(bankAccount)}&limit=10&offset=0`
      : '',
    { active: bankAccount !== '', scopes: [...BANK_SCOPES] },
  );

  const read = async (again: boolean): Promise<void> => {
    if (!file || !bankAccount) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const identity = {
        name: file.name,
        size: file.size,
        modified: file.lastModified,
        bankAccount,
        again: again ? { header, columns, dateFormat, amountFormat } : null,
        importDuplicates,
      };
      const done = await uploads.run(
        JSON.stringify(identity),
        '',
        identity,
        (key, signal) => {
          const body = new FormData();
          body.append('file', file);
          body.append('bankAccount', bankAccount);
          if (importDuplicates) body.append('importDuplicates', 'true');
          if (again) {
            body.append('headerIndex', String(header));
            body.append(
              'mapping',
              JSON.stringify(
                columns
                  .map((mapsTo, index) => ({ index, mapsTo }))
                  .filter((item) => item.mapsTo),
              ),
            );
            if (dateFormat) body.append('dateFormat', dateFormat);
            if (amountFormat) body.append('amountFormat', amountFormat);
          }
          return api
            .request<{ data: Preview }>({
              path: 'accounting/bank/statements',
              method: 'POST',
              body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data);
        },
      );
      if (!done) return;
      setPreview(done);
      setHeader(done.detected.headerIndex);
      setColumns(
        Array.from(
          {
            length: Math.max(
              0,
              ...done.detected.columns.map((c) => c.index + 1),
            ),
          },
          (_, index) =>
            done.detected.columns.find((column) => column.index === index)
              ?.mapsTo ?? 'doNotImport',
        ),
      );
      setDateFormat(done.detected.dateFormat);
      setAmountFormat(done.detected.amountFormat);
      setTaskId(done.task?.id ?? '');
      setStep('preview');
    } catch (error) {
      const { reason, metadata } = refusalOf(error);
      // The file's header or columns could not be worked out: open the mapping step on the file's own rows, so a person picks the
      // header row and the columns instead of meeting a dead end. (A second refusal after they chose keeps what they chose.)
      if (
        reason === 'ACCOUNTING_BANK_STATEMENT_MAPPING' &&
        metadata.sample &&
        !again
      ) {
        try {
          const sample = JSON.parse(metadata.sample) as string[][];
          const headerIndex = Number(metadata.headerIndex ?? 0);
          const guessed = JSON.parse(
            metadata.columns ?? '[]',
          ) as Detected['columns'][number][];
          const width = Math.max(0, ...sample.map((row) => row.length));
          const found = Array.from({ length: width }, (_, index) => {
            const known = guessed.find((column) => column.index === index);
            return (
              known ?? {
                index,
                headerText: sample[headerIndex]?.[index] ?? '',
                mapsTo: 'doNotImport',
              }
            );
          });
          setPreview({
            log: {},
            detected: {
              headerIndex,
              columns: found,
              dateFormat: '',
              amountFormat: '',
              fromBankMapping: false,
            },
            sample,
            rowOffset: 0,
            skipped: [],
            conflicts: [],
          });
          setHeader(headerIndex);
          setColumns(found.map((column) => column.mapsTo));
          setDateFormat('');
          setAmountFormat('');
          setTaskId('');
          setStep('preview');
          return;
        } catch {
          // Fall through to the plain refusal below.
        }
      }
      setProblem(
        t(`docs.errors.${reason}`, {
          defaultValue: t(`accountingBank.statement.errors.${reason}`, {
            defaultValue: t('accountingBank.statement.errors.generic'),
          }),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (): Promise<void> => {
    setBusy(true);
    try {
      const sent = await confirmSubmission.run({ taskId }, (key, signal) =>
        api
          .request({
            path: `accounting/bank/statements/${encodeURIComponent(taskId)}/confirm`,
            method: 'POST',
            json: {},
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) return;
      announceDataChange({ scopes: [...BANK_SCOPES] });
      setStep('run');
    } catch (error) {
      const { reason } = refusalOf(error);
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: t('accountingBank.statement.errors.generic'),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  // The words of a bank transaction's fields, so the preview names "Ngày" and "Rút ra", not `date` and `withdrawal`.
  const description = useQuery({
    queryKey: ['documents-describe', 'bankTransaction'],
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: DocumentTypeDescription }>({
          path: 'documents/bankTransaction',
          signal,
        })
      ).data,
  });
  const fieldTitles = useMemo(
    () =>
      Object.fromEntries(
        (description.data?.fields ?? []).map((field) => [
          field.name,
          t(field.title),
        ]),
      ),
    [description.data, t],
  );
  const targets = columns.filter((target) => target !== 'doNotImport');
  const ready = mappingReady(targets);
  const task = useExcelTask(step === 'preview' && taskId ? taskId : '');
  const counts = task.data?.counts ?? {};
  const writes = (counts.created ?? 0) + (counts.updated ?? 0);
  const sampleRows = useMemo(
    () => preview?.sample.slice(0, 8) ?? [],
    [preview],
  );
  const reset = (): void => {
    setStep('file');
    setPreview(undefined);
    setFile(undefined);
    setTaskId('');
    history.reload();
  };

  return (
    <PageContainer data-slot='bank-statement-page'>
      <PageHeader
        compact
        inlineActions
        title={t('accountingBank.statement.title')}
        description={t('accountingBank.statement.description')}
        icon={FileUp}
        tone='green'
        actions={
          <Button
            variant='outline'
            className='pointer-coarse:min-h-11'
            nativeButton={false}
            render={<Link to='/accounting/bank-reconciliation' />}
          >
            <Landmark aria-hidden />
            {t('accountingBank.statement.toReconciliation')}
          </Button>
        }
      />

      {step === 'file' ? (
        <section
          className='flex max-w-2xl flex-col gap-4'
          data-slot='bank-statement-file'
        >
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='bank-statement-account'>
              {t('accountingBank.recon.account')}
            </Label>
            <CatalogPicker
              id='bank-statement-account'
              label={t('accountingBank.recon.account')}
              noun={t('accountingBank.recon.accountNoun')}
              source='documents/bankTransaction/options/bankAccount'
              value={bankAccount || null}
              onChange={(id) =>
                setParams((current) => {
                  const next = new URLSearchParams(current);
                  if (id) next.set('account', id);
                  else next.delete('account');
                  return next;
                })
              }
              icon={Landmark}
              tone='green'
              clamp={1}
              emptyText={t('accountingBank.recon.chooseAccount')}
            />
          </div>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor={inputId}>
              {t('accountingBank.statement.file')}
            </Label>
            <FileDrop
              id={inputId}
              accept='.xlsx,.csv,.sta,.mt940,.txt'
              file={file}
              onChange={setFile}
              prompt={t('accountingBank.statement.chooseFile')}
              replace={t('accountingBank.statement.replaceFile')}
            />
            <p className='text-xs text-muted-foreground'>
              {t('accountingBank.statement.fileHint')}
            </p>
          </div>
          {/* No password box: the server cannot read a protected file yet (`..._PASSWORD`), so asking for one promised more than it does. */}
          <Label className='flex min-h-11 items-center gap-2 text-sm font-normal'>
            <Checkbox
              checked={importDuplicates}
              onCheckedChange={(checked) =>
                setImportDuplicates(checked === true)
              }
            />
            {t('accountingBank.statement.importDuplicates')}
          </Label>
          {problem ? (
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          ) : null}
          <div>
            <PendingButton
              busy={busy}
              disabled={!file || !bankAccount}
              className='pointer-coarse:min-h-11'
              onClick={() => void read(false)}
            >
              {t('accountingBank.statement.read')}
            </PendingButton>
          </div>
        </section>
      ) : null}

      {step === 'preview' && preview ? (
        <div className='flex flex-col gap-5' data-slot='bank-statement-preview'>
          <section className='flex flex-col gap-3'>
            <h2 className='text-base font-semibold'>
              {t('accountingBank.statement.detected')}
            </h2>
            <p className='text-sm text-muted-foreground'>
              {!taskId
                ? t('accountingBank.statement.needsMapping')
                : preview.detected.fromBankMapping
                  ? t('accountingBank.statement.fromBank')
                  : t('accountingBank.statement.fromHeader')}
            </p>
            {problem ? (
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertDescription>{problem}</AlertDescription>
              </Alert>
            ) : null}
            <div className='grid gap-3 sm:grid-cols-3'>
              <div className='flex flex-col gap-1.5'>
                <Label htmlFor='bank-statement-header'>
                  {t('accountingBank.statement.headerRow')}
                </Label>
                <Input
                  id='bank-statement-header'
                  inputMode='numeric'
                  value={String(header + 1)}
                  onChange={(event) => {
                    const n = Number(event.target.value.replace(/\D/gu, ''));
                    setHeader(Math.max(0, n - 1));
                  }}
                />
              </div>
              <div className='flex flex-col gap-1.5'>
                <Label htmlFor='bank-statement-date-format'>
                  {t('accountingBank.statement.dateFormat')}
                </Label>
                <Select
                  value={dateFormat}
                  onValueChange={(next) => setDateFormat(String(next ?? ''))}
                >
                  <SelectTrigger
                    id='bank-statement-date-format'
                    aria-label={t('accountingBank.statement.dateFormat')}
                    className='w-full pointer-coarse:min-h-11'
                  >
                    <SelectValue>
                      {(value: string | null) =>
                        value ? dateFormatText(value) : ''
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      ...DATE_FORMATS,
                      ...(dateFormat &&
                      !(DATE_FORMATS as readonly string[]).includes(dateFormat)
                        ? [dateFormat]
                        : []),
                    ].map((format) => (
                      <SelectItem key={format} value={format}>
                        {dateFormatText(format)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='flex flex-col gap-1.5'>
                <Label>{t('accountingBank.statement.amountFormat')}</Label>
                <Select
                  value={amountFormat}
                  onValueChange={(next) => setAmountFormat(String(next ?? ''))}
                >
                  <SelectTrigger
                    aria-label={t('accountingBank.statement.amountFormat')}
                    className='w-full pointer-coarse:min-h-11'
                  >
                    <SelectValue>
                      {(value: string | null) =>
                        value
                          ? t(
                              `accountingBank.statement.amountFormats.${value}`,
                              {
                                defaultValue: value,
                              },
                            )
                          : ''
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {AMOUNT_FORMATS.map((format) => (
                      <SelectItem key={format} value={format}>
                        {t(`accountingBank.statement.amountFormats.${format}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <ul
              className='grid gap-2 sm:grid-cols-2'
              data-slot='bank-statement-columns'
            >
              {preview.detected.columns.map((column) => (
                <li
                  key={column.index}
                  className='flex min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-3'
                >
                  <span className='truncate text-sm font-medium'>
                    {textOf(preview.sample[header]?.[column.index]) ||
                      column.headerText ||
                      t('accountingBank.statement.noHeader', {
                        n: column.index + 1,
                      })}
                  </span>
                  <Select
                    value={columns[column.index] ?? 'doNotImport'}
                    onValueChange={(next) =>
                      setColumns((current) => {
                        const copy = [...current];
                        copy[column.index] = String(next ?? 'doNotImport');
                        return copy;
                      })
                    }
                  >
                    <SelectTrigger
                      aria-label={column.headerText}
                      className='w-full pointer-coarse:min-h-11'
                    >
                      <SelectValue>
                        {(value: string | null) =>
                          t(
                            `accountingBank.statement.targets.${value || 'doNotImport'}`,
                          )
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {TARGETS.map((target) => (
                        <SelectItem key={target} value={target}>
                          {t(`accountingBank.statement.targets.${target}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
            {!ready ? (
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertDescription>
                  {t('accountingBank.statement.needColumns')}
                </AlertDescription>
              </Alert>
            ) : null}
            <div>
              <PendingButton
                busy={busy}
                variant='outline'
                disabled={!ready}
                className='pointer-coarse:min-h-11'
                onClick={() => void read(true)}
              >
                {t('accountingBank.statement.readAgain')}
              </PendingButton>
            </div>
            {sampleRows.length > 0 ? (
              <details className='text-sm' open={!taskId}>
                <summary className='min-h-11 cursor-pointer py-2'>
                  {t('accountingBank.statement.sample')}
                </summary>
                <div className='overflow-x-auto rounded-lg border'>
                  <table className='w-full text-xs'>
                    <tbody>
                      {sampleRows.map((cells, rowIndex) => (
                        <tr key={rowIndex} className='border-b last:border-b-0'>
                          {cells.map((cell, cellIndex) => (
                            <td
                              key={cellIndex}
                              className='whitespace-nowrap px-2 py-1'
                            >
                              {textOf(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : null}
          </section>

          {preview.skipped.length > 0 ? (
            <section
              className='flex flex-col gap-2'
              data-slot='bank-statement-skipped'
            >
              <h2 className='text-base font-semibold'>
                {t('accountingBank.statement.skipped', {
                  count: preview.skipped.length,
                })}
              </h2>
              <ul className='flex flex-col gap-1 text-sm'>
                {preview.skipped.slice(0, 50).map((line) => (
                  <li
                    key={line.row}
                    className='flex flex-wrap gap-x-3 rounded-md border bg-card px-3 py-2'
                  >
                    <span className='tabular-nums'>
                      {t('accountingBank.statement.row', { n: line.row })}
                    </span>
                    <span>
                      {t(`accountingBank.statement.skipReason.${line.reason}`)}
                    </span>
                    {line.date ? (
                      <span className='tabular-nums'>{dayText(line.date)}</span>
                    ) : null}
                    {line.description ? (
                      <span className='min-w-0 break-words text-muted-foreground'>
                        {line.description}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {preview.conflicts.length > 0 ? (
            <section
              className='flex flex-col gap-2'
              data-slot='bank-statement-conflicts'
            >
              <h2 className='text-base font-semibold'>
                {t('accountingBank.statement.conflicts', {
                  count: preview.conflicts.length,
                })}
              </h2>
              <p className='text-sm text-muted-foreground'>
                {t('accountingBank.statement.conflictsHint')}
              </p>
              <ul className='flex flex-col gap-1 text-sm'>
                {preview.conflicts.slice(0, 30).map((row, index) => (
                  <li
                    key={index}
                    className='flex flex-wrap gap-x-3 rounded-md border bg-card px-3 py-2'
                  >
                    <span className='tabular-nums'>{textOf(row.date)}</span>
                    <span className='min-w-0 break-words'>
                      {textOf(row.description)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {taskId ? (
            <section
              className='flex flex-col gap-3'
              data-slot='bank-statement-rows'
            >
              <h2 className='text-base font-semibold'>
                {t('accountingBank.statement.rows')}
              </h2>
              <div className='flex flex-wrap gap-2'>
                {(['created', 'updated'] as const).map((name) => (
                  <Button
                    key={name}
                    size='sm'
                    variant={outcome === name ? 'default' : 'outline'}
                    className='pointer-coarse:min-h-11'
                    onClick={() => setOutcome(name)}
                  >
                    {t(`accountingBank.statement.outcome.${name}`, {
                      count: counts[name] ?? 0,
                    })}
                  </Button>
                ))}
              </div>
              {task.data ? (
                <PreviewList
                  taskId={taskId}
                  outcome={outcome}
                  titles={fieldTitles}
                  task={task.data}
                  // The account is chosen above for the whole file, and a line has no number of its own.
                  hideFields={['bankAccount', 'currency']}
                  keyless
                />
              ) : (
                <Loading />
              )}
            </section>
          ) : null}

          <div className='flex flex-wrap gap-2'>
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={reset}
            >
              {t('accountingBank.statement.back')}
            </Button>
            <PendingButton
              busy={busy}
              disabled={!taskId || writes === 0}
              className='pointer-coarse:min-h-11'
              onClick={() => void confirm()}
            >
              {t('accountingBank.statement.confirm', { count: writes })}
            </PendingButton>
          </div>
        </div>
      ) : null}

      {step === 'run' ? (
        <RunStep
          taskId={taskId}
          title={t('accountingBank.statement.title')}
          onAgain={reset}
        />
      ) : null}

      {bankAccount && step === 'file' ? (
        <StatementHistory
          rows={history.data?.data.rows ?? []}
          loading={history.loading}
        />
      ) : null}
    </PageContainer>
  );
}

function StatementHistory({
  rows,
  loading,
}: {
  readonly rows: readonly LogRow[];
  readonly loading: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [busy, setBusy] = useState<string>();
  const undo = async (row: LogRow): Promise<void> => {
    if (!row.taskId) return;
    setBusy(row.id);
    try {
      await submission.run({ taskId: row.taskId }, (key, signal) =>
        api.request({
          path: `excel/imports/${encodeURIComponent(row.taskId!)}/undo`,
          method: 'POST',
          json: {},
          headers: { 'Idempotency-Key': key },
          signal,
        }),
      );
      announceDataChange({ scopes: [...BANK_SCOPES] });
      toaster.show({
        type: 'success',
        title: t('accountingBank.statement.undone'),
      });
    } catch (error) {
      const { reason } = refusalOf(error);
      toaster.show({
        type: 'error',
        title: t(`excel.errors.${reason}`, {
          defaultValue: t('accountingBank.statement.errors.generic'),
        }),
      });
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <section className='flex flex-col gap-2' data-slot='bank-statement-history'>
      <h2 className='text-base font-semibold'>
        {t('accountingBank.statement.history')}
      </h2>
      {loading ? <Loading /> : null}
      {!loading && rows.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('accountingBank.statement.noHistory')}
        </p>
      ) : null}
      <ul className='flex flex-col gap-2'>
        {rows.map((row) => (
          <li
            key={row.id}
            className='flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm'
          >
            <span className='flex min-w-0 flex-col'>
              <span className='break-words font-medium'>{row.fileName}</span>
              <span className='text-xs text-muted-foreground tabular-nums'>
                {dayText(row.startDate ?? '')} - {dayText(row.endDate ?? '')},{' '}
                {t('accountingBank.statement.lines', {
                  count: row.numberOfTransactions,
                })}
              </span>
            </span>
            {row.taskId && row.status === 'completed' ? (
              <PendingButton
                busy={busy === row.id}
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => void undo(row)}
              >
                {t('accountingBank.statement.undo')}
              </PendingButton>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
