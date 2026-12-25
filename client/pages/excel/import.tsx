import {
  ApiClientError,
  useApiClient,
  usePageBreadcrumb,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRightIcon,
  CircleAlertIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  FileUpIcon,
} from 'lucide-react';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import {
  downloadTaskFile,
  isActive,
  refusalOf,
  rowsText,
  useExcelTask,
  valueText,
  type ExcelTask,
  type PlanItem,
  type PlanOutcome,
  type PreviewPage,
} from '#components/excel/model';
import {
  downloadImportTemplate,
  importFieldTitles,
} from '#components/excel/template';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PendingButton } from '#components/pending-button';
import { ScrollTabs } from '#components/scroll-tabs';
import { StatusBadge } from '#components/status-badge';
import { TaskProgress } from '#components/task-progress';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { Tabs, TabsContent } from '#components/ui/tabs';
import { SHELL_PAGE_TONES } from '#lib/module-tone';
import { useGoOrigin, useReturnOrigin } from '#lib/return-origin';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
  useSubmissions,
} from '#hooks/use-submissions';
import { cn } from 'cn';

import { SettingsError } from '../settings/shared.js';

type Step = 'file' | 'preview' | 'run';
const STEPS: readonly Step[] = ['file', 'preview', 'run'];
const OUTCOMES: readonly PlanOutcome[] = [
  'created',
  'updated',
  'unchanged',
  'failed',
];
const OUTCOME_TONE: Readonly<
  Record<PlanOutcome, 'success' | 'info' | 'neutral' | 'danger'>
> = {
  created: 'success',
  updated: 'info',
  unchanged: 'neutral',
  failed: 'danger',
};
const PAGE = 50;

/**
 * Route `/excel/import/:type`, "Nhập Excel" (permissions.md, "Các bước"): choose a file (with the template beside it),
 * see what each record will become, old → new, then run it in the background. Every check is the server's: the type's
 * `import` action, the fields the person may write, and each record's own rules when it is written.
 */
export default function ExcelImportPage(): ReactElement {
  const { type = '' } = useParams();
  const { t } = useTranslation();
  const api = useApiClient();
  const describe = useQuery({
    queryKey: ['documents-describe', type],
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: DocumentTypeDescription }>({
          path: `documents/${encodeURIComponent(type)}`,
          signal,
        })
      ).data,
    // An unknown type or one the person may not open answers 4xx at once: say so instead of retrying.
    retry: (count, error) =>
      !(error instanceof ApiClientError && error.status < 500) && count < 3,
  });
  const settings = useQuery({
    queryKey: ['excel-settings'],
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: { maxImportRows: number } }>({
          path: 'excel/settings',
          signal,
        })
      ).data,
  });
  const [taskId, setTaskId] = useState<string>();
  const [step, setStep] = useState<Step>('file');
  const description = describe.data;
  const title = description ? t(description.title) : '';
  const titles = useMemo(
    () => (description ? importFieldTitles(description, t) : {}),
    [description, t],
  );
  const heading = title
    ? t('excel.import.title', { title })
    : t('excel.import.titlePlain');
  // The parent is the Excel page, also while the type loads or fails (frontend navigation.md).
  usePageBreadcrumb([
    { label: t('excel.page.title'), to: { pathname: '/excel', search: '' } },
    { label: heading },
  ]);

  return (
    <PageContainer>
      <PageHeader
        icon={FileUpIcon}
        tone={SHELL_PAGE_TONES.excel}
        title={heading}
        description={t('excel.import.description')}
      />
      <Stepper step={step} />
      {describe.error ? (
        <SettingsError
          error={describe.error}
          retry={() => void describe.refetch()}
        />
      ) : null}
      {!description && !describe.error ? <Loading /> : null}
      {description && step === 'file' ? (
        <FileStep
          type={type}
          title={title}
          titles={titles}
          maxRows={settings.data?.maxImportRows}
          onPreviewed={(id) => {
            setTaskId(id);
            setStep('preview');
          }}
        />
      ) : null}
      {description && step === 'preview' && taskId ? (
        <PreviewStep
          taskId={taskId}
          titles={titles}
          isDocument={description.kind === 'document'}
          onBack={() => {
            setTaskId(undefined);
            setStep('file');
          }}
          onConfirmed={() => setStep('run')}
        />
      ) : null}
      {step === 'run' && taskId ? (
        <RunStep
          taskId={taskId}
          title={title}
          onAgain={() => {
            setTaskId(undefined);
            setStep('file');
          }}
        />
      ) : null}
    </PageContainer>
  );
}

/** Three steps that happen in order, so they are numbered. */
/** A workbook may take longer than an ordinary write to send before its answer is unknown. */
const UPLOAD_TIMEOUT = 10 * 60_000;

function Stepper({ step }: { readonly step: Step }): ReactElement {
  const { t } = useTranslation();
  const at = STEPS.indexOf(step);
  return (
    <ol
      className='flex items-center gap-2 text-sm'
      aria-label={t('excel.import.steps')}
    >
      {STEPS.map((item, index) => (
        <li
          key={item}
          className='flex min-w-0 items-center gap-2'
          aria-current={index === at ? 'step' : undefined}
        >
          <span
            className={cn(
              'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums',
              index < at && 'border-primary bg-primary text-primary-foreground',
              index === at && 'border-primary text-primary',
              index > at && 'border-border text-muted-foreground',
            )}
          >
            {index + 1}
          </span>
          <span
            className={cn(
              'truncate',
              index === at ? 'font-medium' : 'text-muted-foreground',
              index !== at && 'max-sm:sr-only',
            )}
          >
            {t(`excel.import.step.${item}`)}
          </span>
          {index < STEPS.length - 1 ? (
            <ArrowRightIcon
              className='size-4 shrink-0 text-muted-foreground'
              aria-hidden
            />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function FileStep({
  type,
  title,
  titles,
  maxRows,
  onPreviewed,
}: {
  readonly type: string;
  readonly title: string;
  readonly titles: Readonly<Record<string, string>>;
  readonly maxRows?: number;
  readonly onPreviewed: (taskId: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // One operation key per file, kept until its preview is confirmed: choosing the same file again after a lost answer
  // retries under that key and makes one preview; another file is not held back by it (submission.md; import-export.md).
  const uploads = useSubmissions({ timeoutMs: UPLOAD_TIMEOUT });
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [fetchingTemplate, setFetchingTemplate] = useState(false);
  const number = new Intl.NumberFormat(i18n.language);

  const template = async () => {
    setFetchingTemplate(true);
    try {
      await downloadImportTemplate(api, {
        type,
        title,
        titles,
        locale: i18n.language,
        suffix: t('excel.import.templateSuffix'),
      });
    } catch {
      toaster.show({ type: 'error', title: t('excel.errors.download') });
    } finally {
      setFetchingTemplate(false);
    }
  };

  const upload = async (file: File) => {
    setProblem(undefined);
    if (!/\.xlsx$/iu.test(file.name)) {
      setProblem(t('excel.errors.FILE_UNREADABLE'));
      return;
    }
    setBusy(true);
    try {
      const identity = {
        type,
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        titles,
        typeTitle: title,
        locale: i18n.language,
      };
      const previewed = await uploads.run(
        JSON.stringify(identity),
        '',
        identity,
        (key, signal) => {
          const body = new FormData();
          body.append('file', file);
          body.append('titles', JSON.stringify(titles));
          body.append('typeTitle', title);
          body.append('locale', i18n.language);
          return api
            .request<{ data: ExcelTask }>({
              path: `excel/types/${encodeURIComponent(type)}/imports`,
              method: 'POST',
              body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data);
        },
      );
      if (!previewed) return;
      onPreviewed(previewed.id);
    } catch (error) {
      const { reason, metadata } = refusalOf(error);
      setProblem(
        t(`excel.errors.${reason ?? 'generic'}`, {
          defaultValue: t('excel.errors.generic'),
          max: metadata.max ? number.format(Number(metadata.max)) : '',
          maxMb: metadata.maxMb ?? '',
        }),
      );
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const drop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !busy) void upload(file);
  };

  return (
    <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]'>
      <div className='flex flex-col gap-3'>
        <label
          htmlFor={inputId}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={cn(
            'flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-card p-6 text-center transition-colors focus-within:ring-2 focus-within:ring-ring',
            dragging && 'border-primary bg-primary/5',
            busy && 'pointer-events-none opacity-70',
          )}
        >
          <FileSpreadsheetIcon
            className='size-10 text-muted-foreground'
            aria-hidden
          />
          <span className='font-medium'>
            {busy ? t('excel.import.reading') : t('excel.import.drop')}
          </span>
          <span className='text-sm text-muted-foreground'>
            {t('excel.import.limits', {
              max: maxRows ? number.format(maxRows) : '…',
            })}
          </span>
          <span className='inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium'>
            {t('excel.import.choose')}
          </span>
          <input
            id={inputId}
            ref={inputRef}
            type='file'
            accept='.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            className='sr-only'
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
            }}
          />
        </label>
        {busy ? (
          <Loading label={t('excel.import.reading')} className='min-h-10' />
        ) : null}
        {problem ? (
          <p
            role='alert'
            className='flex items-start gap-2 text-sm text-destructive'
          >
            <CircleAlertIcon className='mt-0.5 size-4 shrink-0' aria-hidden />
            {problem}
          </p>
        ) : null}
      </div>
      <aside className='flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm'>
        <h2 className='font-semibold'>{t('excel.import.templateTitle')}</h2>
        <p className='text-muted-foreground'>
          {t('excel.import.templateHint')}
        </p>
        <PendingButton
          busy={fetchingTemplate}
          variant='outline'
          onClick={() => void template()}
        >
          <DownloadIcon />
          {t('excel.import.template')}
        </PendingButton>
        <h2 className='pt-2 font-semibold'>{t('excel.import.rulesTitle')}</h2>
        <ul className='flex list-disc flex-col gap-1.5 pl-4 text-muted-foreground'>
          <li>{t('excel.import.ruleKey')}</li>
          <li>{t('excel.import.ruleEmpty')}</li>
          <li>{t('excel.import.ruleLines')}</li>
          <li>{t('excel.import.ruleSubmitted')}</li>
        </ul>
      </aside>
    </div>
  );
}

function PreviewStep({
  taskId,
  titles,
  isDocument,
  onBack,
  onConfirmed,
}: {
  readonly taskId: string;
  readonly titles: Readonly<Record<string, string>>;
  readonly isDocument: boolean;
  readonly onBack: () => void;
  readonly onConfirmed: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { data: task } = useExcelTask(taskId);
  const counts = task?.counts ?? {};
  const first =
    OUTCOMES.find((outcome) => (counts[outcome] ?? 0) > 0) ?? 'created';
  const [tab, setTab] = useState<PlanOutcome>();
  const outcome = tab ?? first;
  const [submitAfter, setSubmitAfter] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Nhập retried after a lost answer queues one import (submission.md; import-export.md).
  const submission = useSubmission();
  const number = new Intl.NumberFormat(i18n.language);
  const writes = (counts.created ?? 0) + (counts.updated ?? 0);
  const ignored = Array.isArray(task?.options.ignored)
    ? (task.options.ignored as string[])
    : [];

  const confirm = async () => {
    setConfirming(true);
    try {
      const json = { submitAfter };
      const sent = await submission.run({ taskId, json }, (key, signal) =>
        api
          .request({
            path: `excel/imports/${encodeURIComponent(taskId)}/confirm`,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) return;
      onConfirmed();
    } catch (error) {
      settleSubmission(submission, error);
      const { reason } = refusalOf(error);
      toaster.show({
        type: 'error',
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`excel.errors.${reason ?? 'generic'}`, {
              defaultValue: t('excel.errors.generic'),
            }),
      });
    } finally {
      setConfirming(false);
    }
  };

  if (!task) return <Loading />;
  return (
    <div className='flex flex-col gap-4 pb-20 md:pb-0'>
      <p className='text-sm text-muted-foreground'>
        {t('excel.preview.summary', {
          file: task.fileName ?? '',
          rows: number.format(task.total ?? 0),
        })}
      </p>
      {(counts.untried ?? 0) > 0 ? (
        <p className='text-sm text-muted-foreground' data-slot='excel-untried'>
          {t('excel.preview.untried', {
            n: number.format(counts.tried ?? 0),
          })}
        </p>
      ) : null}
      {ignored.length ? (
        <p className='flex items-start gap-2 text-sm text-(--status-warning)'>
          <CircleAlertIcon className='mt-0.5 size-4 shrink-0' aria-hidden />
          {t('excel.preview.ignored', { columns: ignored.join(', ') })}
        </p>
      ) : null}
      <Tabs
        value={outcome}
        onValueChange={(value) => setTab(value as PlanOutcome)}
      >
        <ScrollTabs
          label={t('excel.preview.tabs')}
          value={outcome}
          tabs={OUTCOMES.map((item) => ({
            value: item,
            label: t(`excel.preview.outcome.${item}`),
            count: counts[item] ?? 0,
          }))}
        />
        {OUTCOMES.map((item) => (
          <TabsContent key={item} value={item} className='pt-3'>
            {item === outcome ? (
              <PreviewList
                taskId={taskId}
                outcome={item}
                titles={titles}
                task={task}
              />
            ) : null}
          </TabsContent>
        ))}
      </Tabs>
      <div className='flex flex-wrap items-center gap-3 border-t border-border bg-background py-3 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:px-4'>
        <Button variant='outline' onClick={onBack}>
          {t('excel.preview.back')}
        </Button>
        {task.hasErrors ? (
          <Button
            variant='outline'
            onClick={() => void downloadTaskFile(api, task, 'errors')}
          >
            <DownloadIcon />
            <span className='max-sm:sr-only'>
              {t('excel.task.downloadErrors')}
            </span>
          </Button>
        ) : null}
        <span className='flex-1' />
        {isDocument && (counts.created ?? 0) > 0 ? (
          <Label className='flex min-h-11 items-center gap-2 text-sm font-normal'>
            <Checkbox
              checked={submitAfter}
              onCheckedChange={(checked) => setSubmitAfter(checked === true)}
            />
            {t('excel.preview.submitAfter')}
          </Label>
        ) : null}
        <PendingButton
          busy={confirming}
          disabled={!writes}
          onClick={() => void confirm()}
        >
          {writes
            ? t('excel.preview.confirm', {
                count: writes,
                n: number.format(writes),
              })
            : t('excel.preview.nothing')}
        </PendingButton>
      </div>
    </div>
  );
}

export function PreviewList({
  taskId,
  outcome,
  titles,
  task,
  hideFields = [],
  keyless = false,
}: {
  /** Fields the caller already shows elsewhere on its screen (the bank account a whole statement goes to): not repeated on every row. */
  readonly hideFields?: readonly string[];
  /** The rows have no key a person knows (a statement line): each reads as "Row N" of the file, not as its internal key. */
  readonly keyless?: boolean;
  readonly taskId: string;
  readonly outcome: PlanOutcome;
  readonly titles: Readonly<Record<string, string>>;
  readonly task: ExcelTask;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [pages, setPages] = useState(1);
  const query = useQuery({
    queryKey: ['excel-preview', taskId, outcome, pages],
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: PreviewPage }>({
          path: `excel/imports/${encodeURIComponent(taskId)}/preview`,
          query: { outcome, limit: Math.min(pages * PAGE, 200), offset: 0 },
          signal,
        })
      ).data,
    placeholderData: (previous) => previous,
  });
  if (query.error)
    return (
      <SettingsError error={query.error} retry={() => void query.refetch()} />
    );
  if (!query.data) return <Loading />;
  const columnTitle = (key?: string) =>
    key
      ? (titles[key] ??
        query.data.columns.find((column) => column.key === key)?.title ??
        key)
      : '';
  if (!query.data.items.length)
    return (
      <p className='py-6 text-center text-sm text-muted-foreground'>
        {t(`excel.preview.empty.${outcome}`)}
      </p>
    );
  return (
    <div className='flex flex-col gap-2'>
      <ul className='flex flex-col gap-2'>
        {query.data.items.map((item) => (
          <PreviewItem
            key={item.index}
            item={item}
            columnTitle={columnTitle}
            titles={titles}
            lineKey={query.data.columns.find((c) => c.line)?.line}
            names={query.data.names}
            hideFields={hideFields}
            keyless={keyless}
          />
        ))}
      </ul>
      {query.data.total > query.data.items.length && pages * PAGE < 200 ? (
        <Button
          variant='outline'
          className='self-start'
          onClick={() => setPages(pages + 1)}
        >
          {t('excel.preview.more', {
            shown: query.data.items.length,
            total: query.data.total,
          })}
        </Button>
      ) : query.data.total > query.data.items.length ? (
        <p className='text-sm text-muted-foreground'>
          {t(
            task.hasErrors && outcome === 'failed'
              ? 'excel.preview.moreInErrorFile'
              : 'excel.preview.moreAfter',
            {
              shown: query.data.items.length,
              total: query.data.total,
            },
          )}
        </p>
      ) : null}
    </div>
  );
}

/** One record of the preview: its key and rows, then what changes, old → new, or why it will not be imported. */
function PreviewItem({
  item,
  columnTitle,
  titles,
  lineKey,
  hideFields,
  keyless,
  names,
}: {
  readonly names?: Readonly<Record<string, string>>;
  readonly hideFields: readonly string[];
  readonly keyless: boolean;
  readonly item: PlanItem;
  readonly columnTitle: (key?: string) => string;
  /** The titles sent with the file: they also word each choice, under `<column>=<value>`. */
  readonly titles: Readonly<Record<string, string>>;
  readonly lineKey?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const words = {
    yes: t('excel.values.yes'),
    no: t('excel.values.no'),
    empty: t('excel.values.empty'),
  };
  // A choice is stored as its code ("company"); the person reads it as the file and the screens say it (#180).
  const show = (value: unknown, column: string) =>
    (typeof value === 'string'
      ? (names?.[value] ?? titles[`${column}=${value}`])
      : undefined) ??
    valueText(value, words, i18n.language);
  return (
    <li className='flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-sm'>
      <span className='flex flex-wrap items-center justify-between gap-2'>
        <span className='flex min-w-0 items-center gap-2'>
          <span className='truncate font-medium'>
            {item.label ||
              (keyless
                ? t('excel.preview.row', { rows: rowsText(item.rows) })
                : item.key) ||
              t('excel.preview.noKey')}
          </span>
          <StatusBadge tone={OUTCOME_TONE[item.outcome]} size='sm'>
            {t(`excel.preview.badge.${item.outcome}`)}
          </StatusBadge>
        </span>
        {keyless && !item.label ? null : (
          <span className='text-xs text-muted-foreground tabular-nums'>
            {t(
              item.rows.length > 1 ? 'excel.preview.rows' : 'excel.preview.row',
              { rows: rowsText(item.rows) },
            )}
          </span>
        )}
      </span>
      {item.errors.length ? (
        <ul className='flex flex-col gap-1 text-destructive'>
          {item.errors.map((error) => (
            <li
              key={`${error.row}-${error.column ?? ''}-${error.code}`}
              className='flex items-start gap-2'
            >
              <CircleAlertIcon className='mt-0.5 size-4 shrink-0' aria-hidden />
              <span>
                <span className='tabular-nums'>
                  {t('excel.preview.row', { rows: String(error.row) })}
                </span>
                {': '}
                {t(`excel.problems.${error.code}`, {
                  column: columnTitle(error.column),
                  value: error.value ?? '',
                  defaultValue: error.code,
                })}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {item.changes.some((change) => !hideFields.includes(change.field)) ? (
        <dl className='grid gap-x-3 gap-y-1 sm:grid-cols-[minmax(8rem,auto)_1fr]'>
          {item.changes
            .filter((change) => !hideFields.includes(change.field))
            .map((change) => (
              <div key={change.field} className='contents'>
                <dt className='text-muted-foreground'>
                  {columnTitle(change.field)}
                </dt>
                <dd className='flex min-w-0 flex-wrap items-center gap-1.5 max-sm:pb-1'>
                  {item.outcome === 'updated' ? (
                    <>
                      <span className='break-all text-muted-foreground line-through'>
                        {show(change.before, change.field)}
                      </span>
                      <ArrowRightIcon
                        className='size-3.5 shrink-0 text-muted-foreground'
                        aria-label={t('excel.preview.becomes')}
                      />
                    </>
                  ) : null}
                  <span className='font-medium break-all'>
                    {show(change.after, change.field)}
                  </span>
                </dd>
              </div>
            ))}
        </dl>
      ) : null}
      {item.lines?.length ? (
        <ul className='flex flex-col gap-1 border-t border-border pt-2'>
          {item.lines.map((line) => (
            <li
              key={`${line.kind}-${line.index}`}
              className='flex flex-wrap gap-x-2'
            >
              <span className='text-muted-foreground'>
                {t(`excel.preview.line.${line.kind}`, { index: line.index })}
              </span>
              {line.changes.map((change) => (
                <span key={change.field} className='break-all'>
                  {columnTitle(
                    lineKey ? `${lineKey}.${change.field}` : change.field,
                  )}
                  :{' '}
                  {line.kind === 'changed' ? (
                    <>
                      <span className='text-muted-foreground line-through'>
                        {show(
                          change.before,
                          lineKey ? `${lineKey}.${change.field}` : change.field,
                        )}
                      </span>
                      {' → '}
                    </>
                  ) : null}
                  <span className='font-medium'>
                    {show(
                      change.after,
                      lineKey ? `${lineKey}.${change.field}` : change.field,
                    )}
                  </span>
                </span>
              ))}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function RunStep({
  taskId,
  title,
  onAgain,
}: {
  readonly taskId: string;
  readonly title: string;
  readonly onAgain: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  // Opened from somewhere else (the first setup on the home page): once done, one button goes back there.
  const origin = useReturnOrigin();
  const goOrigin = useGoOrigin();
  const { data: task } = useExcelTask(taskId);
  const number = new Intl.NumberFormat(i18n.language);
  if (!task) return <Loading />;
  const count = (name: string) => number.format(task.counts[name] ?? 0);
  const done = !isActive(task);
  return (
    <div className='flex max-w-2xl flex-col gap-4'>
      <TaskProgress
        status={
          task.status === 'failed'
            ? 'failed'
            : done
              ? 'completed'
              : task.status === 'queued'
                ? 'queued'
                : 'running'
        }
        label={t('excel.run.label', { seq: task.seq ?? '', title })}
        statusLabel={t(`excel.status.${task.status}`)}
        processed={task.processed}
        total={task.total}
        continuesInBackground={!done}
        message={
          done && task.status === 'completed'
            ? t('excel.run.result', {
                created: count('created'),
                updated: count('updated'),
                failed: count('failed'),
                unchanged: count('unchanged'),
              })
            : task.status === 'failed'
              ? t('excel.task.failedMessage')
              : t('excel.run.background')
        }
      />
      {done && task.counts.submitted !== undefined ? (
        <p className='text-sm text-muted-foreground'>
          {t('excel.run.submitted', {
            submitted: count('submitted'),
            failed: count('submitFailed'),
          })}
        </p>
      ) : null}
      <div className='flex flex-wrap gap-2'>
        {done && origin ? (
          <Button onClick={() => void goOrigin(origin)}>
            {t('recordPage.backToList', { list: origin.label })}
          </Button>
        ) : null}
        <Button
          variant={done && origin ? 'outline' : 'default'}
          nativeButton={false}
          render={<Link to={`/excel/tasks/${encodeURIComponent(task.id)}`} />}
        >
          {t('excel.run.open')}
        </Button>
        {done && task.hasErrors ? (
          <Button
            variant='outline'
            onClick={() => void downloadTaskFile(api, task, 'errors')}
          >
            <DownloadIcon />
            {t('excel.task.downloadErrors')}
          </Button>
        ) : null}
        {done ? (
          <Button variant='outline' onClick={onAgain}>
            {t('excel.run.again')}
          </Button>
        ) : (
          <Button variant='outline' onClick={() => void navigate('/excel')}>
            {t('excel.run.leave')}
          </Button>
        )}
      </div>
    </div>
  );
}
