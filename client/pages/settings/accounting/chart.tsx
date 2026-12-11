import {
  useApiClient,
  usePageBreadcrumb,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangle,
  BookOpenText,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Upload,
} from 'lucide-react';
import {
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import {
  SettingsGroup,
  SettingsLayout,
  SettingsSkeleton,
  useSettingTarget,
} from '#components/settings-form';
import { ToneChip } from '#components/tone-chip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import { Skeleton } from '#components/ui/skeleton';
import { useSubmissions } from '#hooks/use-submissions';
import { cn } from 'cn';

import { useCatalogLinks } from '../../catalogs/links.js';
import { useSettingsData, useSettingsLeave } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { ChartPreviewTree, type PreviewAccount } from './chart-preview-tree.js';
import {
  compareErrors,
  errorCount,
  type ErrorComparison,
} from './chart-model.js';
import { ChoiceField } from './form.js';
import { tabPath } from './search-index.js';
import { useErrorWords } from './words.js';

interface Template {
  readonly key: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly accounts: number;
}
interface Status {
  readonly accounts: number;
  readonly costCenters: number;
  readonly hasEntries: boolean;
  readonly chartOfAccounts: string | null;
  readonly createChartOfAccountsBasedOn: string | null;
}
interface LoadResult {
  readonly accounts: number;
  readonly costCenters: number;
  readonly defaultsSet: readonly string[];
  readonly defaultsMissing: readonly string[];
}
interface Problem {
  readonly line: number | null;
  readonly code: string;
  readonly account: string;
  readonly value?: string;
}
interface Preview {
  readonly accounts: readonly PreviewAccount[];
  readonly roots: number;
  readonly problems: readonly Problem[];
  readonly notes: readonly {
    line: number | null;
    code: string;
    account: string;
  }[];
  readonly file: string | null;
  readonly missingRoots: readonly string[];
  readonly missingTypes: readonly string[];
  readonly refusal: string | null;
  readonly defaults: readonly {
    column: string;
    number: string | null;
    name: string;
  }[];
  readonly defaultsMissing: readonly string[];
  readonly ok: boolean;
}
interface DescribedField {
  readonly name: string;
  readonly options?: readonly { value: string; title: string }[];
}

type Source = 'template' | 'file';

const doNothing = (): void => undefined;

/**
 * What a tab of Kế toán passes in the route's state when it sends a person to the Company tab right after a load, so
 * the rows the load filled can say "Vừa điền". Never stored: a reload of the page forgets it.
 */
export interface JustFilledState {
  /** The names of the Company fields the load filled (`accounting.company.fields.<name>`). */
  readonly justFilled: readonly string[];
}

/**
 * System settings → Kế toán → Sơ đồ tài khoản (docs/design/accounting-ui.md, "Tab Sơ đồ tài khoản"): a status card that is
 * always there, then either the lock (the books already have entries) or three numbered steps: choose a source, preview
 * (it runs by itself as soon as a template or a file is chosen, and says how the errors changed since the last preview),
 * load. Loading replaces every account and cost centre, so it asks first; the answer that is already focused is "Huỷ".
 */
export default function AccountingChartPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const words = useErrorWords();
  const submissions = useSubmissions();
  const links = useCatalogLinks('accounting');
  const accountsPath = links.listPath('account');
  // Reached from the chart of accounts, so the trail goes through it (docs/design/cai-dat-gon.md, "Kế toán").
  usePageBreadcrumb([
    {
      label: t('catalogs.account.title'),
      ...(accountsPath ? { to: accountsPath } : {}),
    },
    { label: t('moduleMap.entries.loadChart') },
  ]);
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'update',
  }).can;
  const templatesRequest = useSettingsData<{ data: Template[] }>(
    'accounting/charts',
  );
  const statusRequest = useSettingsData<{ data: Status }>(
    'accounting/charts/status',
  );
  // The words of the root types and account types, as the chart of accounts draws them.
  const described = useSettingsData<{ data: { fields: DescribedField[] } }>(
    'documents/account',
  );
  const optionTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const field of described.data?.data.fields ?? [])
      for (const option of field.options ?? [])
        map.set(`${field.name}.${option.value}`, option.title);
    return map;
  }, [described.data]);
  const rootLabel = useMemo(
    () => (value: string) => t(optionTitle.get(`rootType.${value}`) ?? value),
    [optionTitle, t],
  );
  const typeLabel = useMemo(
    () => (value: string) =>
      t(optionTitle.get(`accountType.${value}`) ?? value),
    [optionTitle, t],
  );

  const [source, setSource] = useState<Source>('template');
  const [templateKey, setTemplateKey] = useState('');
  const [file, setFile] = useState<File>();
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [comparison, setComparison] = useState<ErrorComparison>();
  const [previewId, setPreviewId] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<{ line: number; nonce: number }>();
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LoadResult>();
  const [problem, setProblem] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  // The last preview that was read, to compare the next one with; and a counter so a slow answer to an earlier
  // preview never replaces the answer to the one asked after it.
  const lastRef = useRef<Preview>(undefined);
  const askedRef = useRef(0);

  const templates = templatesRequest.data?.data;
  const status = statusRequest.data?.data;
  const chosenTemplate = templateKey || templates?.[0]?.key || '';
  const leave = useSettingsLeave(loading, false, doNothing);
  // `#chartTemplate` (the settings search) brings the template card into view once the page is in.
  useSettingTarget(Boolean(templates && status));

  /** Reads the chosen source; asked for by choosing, never by a separate button. */
  const runPreview = async (next: {
    source: Source;
    template: string;
    file: File | undefined;
  }) => {
    if (next.source === 'template' ? !next.template : !next.file) return;
    const asked = ++askedRef.current;
    setPreviewing(true);
    setFailed(false);
    setProblem(undefined);
    setResult(undefined);
    setPreview(undefined);
    try {
      let reply: { data: Preview };
      if (next.source === 'template')
        reply = await api.request<{ data: Preview }>({
          path: 'accounting/charts/preview',
          method: 'POST',
          json: { template: next.template },
        });
      else {
        const body = new FormData();
        body.set('file', next.file!);
        reply = await api.request<{ data: Preview }>({
          path: 'accounting/charts/preview-upload',
          method: 'POST',
          body,
        });
      }
      if (asked !== askedRef.current) return;
      setComparison(
        lastRef.current
          ? compareErrors(lastRef.current, reply.data)
          : undefined,
      );
      lastRef.current = reply.data;
      setPreview(reply.data);
      setPreviewId((id) => id + 1);
      setTarget(undefined);
    } catch (error) {
      if (asked !== askedRef.current) return;
      lastRef.current = undefined;
      setComparison(undefined);
      setFailed(true);
      setProblem(words(error));
    } finally {
      if (asked === askedRef.current) setPreviewing(false);
    }
  };
  const current = () => ({ source, template: chosenTemplate, file });
  /** Drops what a source change makes meaningless: the preview, the comparison with the one before, a stale answer. */
  const forget = () => {
    askedRef.current += 1;
    lastRef.current = undefined;
    setPreview(undefined);
    setComparison(undefined);
    setPreviewing(false);
    setFailed(false);
    setProblem(undefined);
    setResult(undefined);
  };

  const chooseSource = (next: Source) => {
    if (next === source) return;
    setSource(next);
    forget();
    void runPreview({ source: next, template: chosenTemplate, file });
  };
  const chooseTemplate = (next: string) => {
    setTemplateKey(next);
    void runPreview({ source: 'template', template: next, file });
  };
  const chooseFile = (chosen: File) => {
    // A second file keeps the first preview to compare with; the first file after a template starts fresh.
    if (source !== 'file') forget();
    setSource('file');
    setFile(chosen);
    void runPreview({ source: 'file', template: chosenTemplate, file: chosen });
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files[0];
    if (dropped && !loading) chooseFile(dropped);
  };

  const load = async () => {
    setLoading(true);
    setProblem(undefined);
    const name = source === 'template' ? `template:${chosenTemplate}` : 'file';
    try {
      const sent = await submissions.run(
        name,
        source === 'file' && file ? `${file.name}:${file.size}` : '',
        { name },
        (idempotency, signal) => {
          if (source === 'template')
            return api.request<{ data: LoadResult }>({
              path: 'accounting/charts/load',
              method: 'POST',
              json: { template: chosenTemplate },
              headers: { 'Idempotency-Key': idempotency },
              signal,
            });
          const body = new FormData();
          body.set('file', file!);
          return api.request<{ data: LoadResult }>({
            path: 'accounting/charts/upload',
            method: 'POST',
            body,
            headers: { 'Idempotency-Key': idempotency },
            signal,
          });
        },
      );
      if (sent) {
        lastRef.current = undefined;
        setComparison(undefined);
        setResult(sent.data);
        setPreview(undefined);
        statusRequest.reload();
        toaster.show({ type: 'success', title: t('accounting.chart.loaded') });
      }
    } catch (error) {
      setProblem(words(error));
    } finally {
      setLoading(false);
      setAsking(false);
    }
  };

  const showProblem = (line: number | null) => {
    if (line === null) return;
    setTarget((before) => ({ line, nonce: (before?.nonce ?? 0) + 1 }));
    // Instant: a smooth page scroll started here is cut short by the table's own smooth scroll to the row.
    treeRef.current?.scrollIntoView({ block: 'nearest' });
    const key = preview?.accounts.find((account) => account.line === line)?.key;
    // The table scrolls the row with a smooth scroll, which some touch browsers drop inside a nested scroller; if the
    // row is still out of the frame after it had time to finish, bring it in at once.
    window.setTimeout(() => {
      const frame = treeRef.current;
      const row = key
        ? frame?.querySelector(`[data-tree-row="${CSS.escape(key)}"]`)
        : null;
      if (!frame || !row) return;
      const box = frame.getBoundingClientRect();
      const at = row.getBoundingClientRect();
      if (at.bottom < box.top || at.top > box.bottom)
        row.scrollIntoView({ block: 'center' });
    }, 700);
  };

  const chartName =
    status?.chartOfAccounts &&
    (templates?.find((item) => item.key === status.chartOfAccounts)?.name ??
      status.chartOfAccounts);
  const column = (name: string) => t(`accounting.company.fields.${name}`);
  const errors = preview ? errorCount(preview) : 0;
  const canLoad = Boolean(preview?.ok) && !loading && !previewing;

  /** Why the load button cannot be pressed, in the words of what to do (never a grey button with no reason). */
  const why = (): string | undefined => {
    if (loading) return undefined;
    if (previewing) return t('accounting.chart.why.previewing');
    if (failed) return t('accounting.chart.why.failed');
    if (!preview) return t('accounting.chart.why.noPreview');
    if (preview.ok) return undefined;
    return source === 'file'
      ? t('accounting.chart.why.fixFile', { count: errors })
      : t('accounting.chart.why.fixTemplate', { count: errors });
  };

  return (
    <SettingsModulePage
      layout='form'
      ownPage
      title={t('moduleMap.entries.loadChart')}
      description={t('ownPages.loadChart')}
    >
      <SettingsError
        error={templatesRequest.error ?? statusRequest.error}
        retry={() => {
          templatesRequest.reload();
          statusRequest.reload();
        }}
      />
      {(!templates || !status) &&
      !templatesRequest.error &&
      !statusRequest.error ? (
        <SettingsSkeleton groups={2} rows={2} />
      ) : null}
      {templates && status ? (
        <SettingsLayout>
          <SettingsGroup
            id='chart-now'
            tone='green'
            icon={BookOpenText}
            title={t('accounting.chart.now.title')}
            description={t('accounting.chart.now.description')}
            headerEnd={
              accountsPath ? (
                <Button
                  variant='outline'
                  size='sm'
                  className='max-sm:hidden'
                  nativeButton={false}
                  render={<Link to={accountsPath} />}
                >
                  {t('accounting.chart.openAccounts')}
                </Button>
              ) : null
            }
          >
            <dl
              data-slot='chart-status'
              className='grid border-t @[760px]/settings:grid-cols-4'
            >
              <Cell label={t('accounting.chart.now.accounts')}>
                <span className='text-20 font-semibold tabular-nums'>
                  {status.accounts}
                </span>
              </Cell>
              <Cell label={t('accounting.chart.now.costCenters')}>
                <span className='text-20 font-semibold tabular-nums'>
                  {status.costCenters}
                </span>
              </Cell>
              {/* `create_chart_of_accounts_based_on`: the template's name shows only under "Standard Template" (company.json depends_on). */}
              <Cell label={t('accounting.chart.now.basedOn')}>
                <span
                  data-slot='chart-based-on'
                  className='flex min-w-0 flex-col text-sm'
                >
                  <span className='font-medium'>
                    {status.createChartOfAccountsBasedOn === 'standardTemplate'
                      ? t('accounting.chart.now.basedOnStandard')
                      : t('accounting.chart.now.basedOnNone')}
                  </span>
                  {status.createChartOfAccountsBasedOn ===
                  'standardTemplate' ? (
                    <span className='text-muted-foreground'>
                      {chartName || t('accounting.chart.now.builtFromNone')}
                    </span>
                  ) : null}
                </span>
              </Cell>
              <Cell label={t('accounting.chart.now.entries')}>
                <ToneChip tone={status.hasEntries ? 'amber' : 'green'}>
                  {status.hasEntries
                    ? t('accounting.chart.now.entriesSome')
                    : t('accounting.chart.now.entriesNone')}
                </ToneChip>
              </Cell>
            </dl>
          </SettingsGroup>

          {status.hasEntries ? (
            <SettingsGroup
              id='chart-locked'
              tone='amber'
              icon={Lock}
              title={t('accounting.chart.reload.title')}
              description={t('accounting.chart.locked.reason')}
            >
              <div
                data-slot='chart-locked'
                className='flex flex-col items-start gap-3 border-t p-4 text-sm @[640px]/settings:px-5'
              >
                <p>{t('accounting.chart.locked.what')}</p>
                {accountsPath ? (
                  <Button
                    variant='outline'
                    nativeButton={false}
                    render={<Link to={accountsPath} />}
                  >
                    {t('accounting.chart.openAccounts')}
                  </Button>
                ) : null}
              </div>
            </SettingsGroup>
          ) : canUpdate && result ? (
            <section
              data-slot='chart-result'
              className='flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm @[640px]/settings:px-5'
            >
              <IconTile icon={CheckCircle2} tone='green' size={32} />
              <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
                <span className='font-medium'>
                  {t('accounting.chart.result.main', {
                    accounts: result.accounts,
                    costCenters: result.costCenters,
                  })}
                </span>
                {result.defaultsSet.length ? (
                  <span>
                    {t('accounting.chart.result.defaultsSet', {
                      count: result.defaultsSet.length,
                    })}
                  </span>
                ) : null}
                {result.defaultsMissing.length ? (
                  <span className='text-muted-foreground'>
                    {t('accounting.chart.result.defaultsMissing', {
                      list: result.defaultsMissing.map(column).join(', '),
                    })}
                  </span>
                ) : null}
              </div>
              {/* The route's state is how the Tài khoản mặc định tab learns which rows were just filled (never stored). */}
              <Button
                variant='outline'
                nativeButton={false}
                render={
                  <Link
                    to={tabPath('accountingDefaultAccounts')}
                    state={
                      {
                        justFilled: result.defaultsSet,
                      } satisfies JustFilledState
                    }
                  />
                }
              >
                {t('accounting.chart.result.viewDefaults')}
              </Button>
            </section>
          ) : canUpdate ? (
            <SettingsGroup
              id='chart-reload'
              tone='green'
              icon={Upload}
              title={t('accounting.chart.reload.title')}
              description={
                status.accounts > 0
                  ? t('accounting.chart.reload.description', {
                      count: status.accounts,
                    })
                  : t('accounting.chart.reload.descriptionEmpty')
              }
            >
              <div
                aria-busy={loading}
                inert={loading}
                className={cn('flex flex-col', loading && 'opacity-60')}
              >
                <Step no={1} done title={t('accounting.chart.step.source')}>
                  <RadioGroup
                    value={source}
                    onValueChange={(next) => chooseSource(next as Source)}
                    aria-label={t('accounting.chart.source.label')}
                    className='grid gap-2.5 @[760px]/settings:grid-cols-2'
                  >
                    <SourceCard
                      on={source === 'template'}
                      value='template'
                      title={t('accounting.chart.source.template')}
                    >
                      {templates.length === 0 ? (
                        <p className='text-sm text-muted-foreground'>
                          {t('accounting.chart.source.noTemplates')}
                        </p>
                      ) : (
                        <ChoiceField
                          id='chart-template'
                          label={t('accounting.chart.source.template')}
                          value={chosenTemplate}
                          options={templates.map((item) => ({
                            value: item.key,
                            label: `${item.name} (${t('accounting.chart.source.accountCount', { count: item.accounts })})`,
                          }))}
                          onChange={chooseTemplate}
                        />
                      )}
                      {/* The accounting regime (Thông tư 99 or 133) is the chart that was loaded: it cannot change once there are entries. */}
                      <p
                        data-slot='chart-regime-note'
                        className='text-sm text-muted-foreground'
                      >
                        {t('financial.tt133.chartNote')}
                      </p>
                    </SourceCard>
                    <SourceCard
                      on={source === 'file'}
                      value='file'
                      title={t('accounting.chart.source.file')}
                    >
                      <input
                        ref={fileRef}
                        type='file'
                        accept='.csv,.xlsx'
                        className='sr-only'
                        tabIndex={-1}
                        aria-label={t('accounting.chart.source.file')}
                        onChange={(event) => {
                          const chosen = event.target.files?.[0];
                          event.target.value = '';
                          if (chosen) chooseFile(chosen);
                        }}
                      />
                      <div
                        data-slot='chart-drop'
                        data-dragging={dragging || undefined}
                        onDragOver={(event) => {
                          event.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={onDrop}
                        className={cn(
                          'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border-[1.5px] border-dashed border-input px-3 py-2.5 text-[0.8125rem] text-muted-foreground',
                          dragging && 'border-primary bg-accent',
                        )}
                      >
                        <FileSpreadsheet
                          aria-hidden
                          className='size-4 shrink-0'
                        />
                        {file && source === 'file' ? (
                          <>
                            <span className='min-w-0 break-all text-foreground'>
                              {file.name}
                            </span>
                            <span className='tabular-nums'>
                              {t('accounting.chart.source.size', {
                                size: Math.max(1, Math.round(file.size / 1024)),
                              })}
                            </span>
                          </>
                        ) : (
                          <span>
                            {dragging
                              ? t('accounting.chart.source.dropHere')
                              : t('accounting.chart.source.fileHint')}
                          </span>
                        )}
                        <Button
                          type='button'
                          variant='ghost'
                          size='sm'
                          className='ml-auto pointer-coarse:h-11'
                          onClick={() => fileRef.current?.click()}
                        >
                          {file && source === 'file'
                            ? t('accounting.chart.source.changeFile')
                            : t('accounting.chart.source.chooseFile')}
                        </Button>
                      </div>
                      <a
                        href='/api/accounting/charts/sample'
                        download
                        className='inline-flex min-h-6 w-fit items-center gap-1.5 text-[0.8125rem] text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11'
                      >
                        <Download aria-hidden className='size-3.5' />
                        {t('accounting.chart.source.sample')}
                      </a>
                    </SourceCard>
                  </RadioGroup>
                </Step>

                <Step
                  no={2}
                  done={Boolean(preview)}
                  title={t('accounting.chart.step.preview')}
                  aside={
                    preview || failed ? (
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        disabled={previewing || loading}
                        className='pointer-coarse:h-11'
                        onClick={() => void runPreview(current())}
                      >
                        {failed
                          ? t('accounting.chart.preview.retry')
                          : t('accounting.chart.preview.rerun')}
                      </Button>
                    ) : null
                  }
                >
                  {previewing ? (
                    <div
                      data-slot='chart-reading'
                      role='status'
                      className='flex flex-col gap-2'
                    >
                      <span className='text-sm text-muted-foreground'>
                        {source === 'file' && file
                          ? t('accounting.chart.preview.readingFile', {
                              name: file.name,
                            })
                          : t('accounting.chart.preview.readingTemplate')}
                      </span>
                      <Skeleton className='h-5 w-2/3' />
                      <Skeleton className='h-24 w-full' />
                    </div>
                  ) : failed ? (
                    <p role='alert' className='text-sm text-destructive'>
                      {problem ?? t('accounting.chart.preview.failed')}
                    </p>
                  ) : preview ? (
                    <PreviewBody
                      preview={preview}
                      comparison={comparison}
                      errors={errors}
                      onPick={showProblem}
                      rootLabel={rootLabel}
                      typeLabel={typeLabel}
                    >
                      {preview.accounts.length ? (
                        <div
                          ref={treeRef}
                          data-slot='chart-tree'
                          className='max-h-[360px] min-w-0 overflow-auto overscroll-contain rounded-lg border'
                        >
                          <ChartPreviewTree
                            key={previewId}
                            accounts={preview.accounts}
                            {...(target ? { target } : {})}
                            rootLabel={rootLabel}
                            typeLabel={typeLabel}
                          />
                        </div>
                      ) : null}
                    </PreviewBody>
                  ) : (
                    <div className='flex flex-wrap items-center gap-3 text-sm text-muted-foreground'>
                      <span>{t('accounting.chart.preview.idle')}</span>
                      {chosenTemplate || file ? (
                        <Button
                          type='button'
                          variant='outline'
                          size='sm'
                          className='pointer-coarse:h-11'
                          onClick={() => void runPreview(current())}
                        >
                          {t('accounting.chart.preview.run')}
                        </Button>
                      ) : null}
                    </div>
                  )}
                </Step>

                <Step
                  no={3}
                  done={false}
                  title={t('accounting.chart.step.load')}
                >
                  <p className='text-[0.8125rem] text-muted-foreground'>
                    {preview?.ok
                      ? preview.defaults.length
                        ? t('accounting.chart.load.sub', {
                            removed: status.accounts,
                            created: preview.accounts.length,
                            defaults: preview.defaults.length,
                          })
                        : t('accounting.chart.load.subNoDefaults', {
                            removed: status.accounts,
                            created: preview.accounts.length,
                          })
                      : t('accounting.chart.load.waiting')}
                  </p>
                </Step>

                {problem && !failed ? (
                  <p
                    role='alert'
                    className='border-t px-4 py-3 text-sm text-destructive @[640px]/settings:px-5'
                  >
                    {problem}
                  </p>
                ) : null}
                <div
                  data-slot='chart-loadbar'
                  className='flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t px-4 py-3.5 @[640px]/settings:px-5'
                >
                  <span
                    data-slot='chart-why'
                    className='mr-auto flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-muted-foreground'
                  >
                    {why() ? (
                      <>
                        <AlertTriangle
                          aria-hidden
                          className='size-4 shrink-0 text-tone-amber-foreground'
                        />
                        {why()}
                      </>
                    ) : null}
                  </span>
                  <PendingButton
                    busy={loading}
                    disabled={!canLoad}
                    pendingLabel={t('accounting.chart.load.busy')}
                    className='max-sm:w-full pointer-coarse:h-11'
                    onClick={() => setAsking(true)}
                  >
                    {t('accounting.chart.load.button')}
                  </PendingButton>
                </div>
              </div>
            </SettingsGroup>
          ) : null}
        </SettingsLayout>
      ) : null}

      <AlertDialog
        open={asking}
        onOpenChange={(open) => {
          if (!open && !loading) setAsking(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('accounting.chart.confirm.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('accounting.chart.confirm.body', {
                removed: status?.accounts ?? 0,
                created: preview?.accounts.length ?? 0,
              })}
              {preview?.defaults.length
                ? ` ${t('accounting.chart.confirm.defaults', {
                    list: preview.defaults
                      .map((item) => column(item.column))
                      .join(', '),
                  })}`
                : ''}{' '}
              <strong>{t('accounting.chart.confirm.irreversible')}</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {/* "Huỷ" is the answer that has the focus: Enter never loads a chart by accident. */}
            <AlertDialogCancel autoFocus disabled={loading}>
              {t('accounting.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              disabled={loading}
              onClick={(event) => {
                event.preventDefault();
                void load();
              }}
            >
              {loading
                ? t('accounting.chart.load.busy')
                : t('accounting.chart.confirm.action')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {leave.dialog}
    </SettingsModulePage>
  );
}

/** One figure of the status card. */
function Cell({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='flex min-w-0 flex-col gap-1 border-t px-4 py-3.5 first:border-t-0 @[640px]/settings:px-5 @[760px]/settings:border-t-0 @[760px]/settings:border-l @[760px]/settings:first:border-l-0'>
      <dt className='text-12 text-muted-foreground'>{label}</dt>
      <dd className='flex min-h-7 items-center'>{children}</dd>
    </div>
  );
}

/** One numbered step: the number (green once it is done), the title, what the step holds. */
function Step({
  no,
  done,
  title,
  aside,
  children,
}: {
  readonly no: number;
  readonly done: boolean;
  readonly title: string;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot='chart-step'
      data-step={no}
      className='grid grid-cols-[1.5rem_minmax(0,1fr)] gap-3 border-t px-4 py-4 @[640px]/settings:px-5'
    >
      <span
        aria-hidden
        className={cn(
          'grid size-6 place-items-center rounded-full text-xs font-semibold',
          done
            ? 'bg-tone-green-surface text-tone-green-foreground'
            : 'bg-muted text-secondary-foreground',
        )}
      >
        {no}
      </span>
      <div className='flex min-w-0 flex-col gap-2.5'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h3 className='text-sm leading-6 font-semibold'>{title}</h3>
          {aside}
        </div>
        {children}
      </div>
    </div>
  );
}

/** One of the two sources: a card with a round radio, outlined in the primary colour while it is the chosen one. */
function SourceCard({
  on,
  value,
  title,
  children,
}: {
  readonly on: boolean;
  readonly value: Source;
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  const id = `chart-source-${value}`;
  return (
    <div
      data-slot='chart-source'
      data-on={on || undefined}
      {...(value === 'template' ? { 'data-setting-id': 'chartTemplate' } : {})}
      className={cn(
        'grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2.5 rounded-xl border bg-card p-3',
        on && 'border-primary ring-1 ring-primary',
      )}
    >
      <RadioGroupItem id={id} value={value} className='mt-0.5' />
      <div className='flex min-w-0 flex-col gap-2'>
        <label
          htmlFor={id}
          className='cursor-pointer text-sm font-semibold pointer-coarse:min-h-8'
        >
          {title}
        </label>
        {children}
      </div>
    </div>
  );
}

/** The summary chips, the problems (a click goes to the row), the notes, then the tree. */
function PreviewBody({
  preview,
  comparison,
  errors,
  onPick,
  rootLabel,
  typeLabel,
  children,
}: {
  readonly preview: Preview;
  readonly comparison: ErrorComparison | undefined;
  readonly errors: number;
  readonly onPick: (line: number | null) => void;
  readonly rootLabel: (value: string) => string;
  readonly typeLabel: (value: string) => string;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-slot='chart-preview' className='flex flex-col gap-3'>
      <div
        data-slot='chart-chips'
        className='flex flex-wrap items-center gap-1.5'
      >
        {preview.file ? null : (
          <>
            <ToneChip tone='slate'>
              {t('accounting.chart.preview.accounts', {
                count: preview.accounts.length,
              })}
            </ToneChip>
            <ToneChip tone='slate'>
              {t('accounting.chart.preview.roots', { count: preview.roots })}
            </ToneChip>
          </>
        )}
        {errors > 0 ? (
          <ToneChip tone='rose'>
            {t('accounting.chart.preview.errors', { count: errors })}
          </ToneChip>
        ) : (
          <ToneChip tone='green'>
            {t('accounting.chart.preview.noProblem')}
          </ToneChip>
        )}
        {preview.ok && preview.defaults.length ? (
          <ToneChip tone='green'>
            {t('accounting.chart.preview.fills', {
              count: preview.defaults.length,
            })}
          </ToneChip>
        ) : null}
        {comparison ? (
          comparison.remaining === 0 ? (
            <ToneChip tone='green' icon={CheckCircle2}>
              {t('accounting.chart.preview.fixed', {
                count: comparison.before,
              })}
            </ToneChip>
          ) : (
            <ToneChip tone='rose'>
              {comparison.added > 0
                ? t('accounting.chart.preview.remaining', {
                    count: comparison.remaining,
                    added: comparison.added,
                  })
                : t('accounting.chart.preview.remainingSame', {
                    count: comparison.remaining,
                  })}
            </ToneChip>
          )
        ) : null}
      </div>
      {preview.file ? (
        <p role='alert' className='text-sm text-destructive'>
          {t(`accounting.chart.preview.file.${preview.file}`)}
        </p>
      ) : null}
      {preview.problems.length ||
      preview.missingRoots.length ||
      preview.missingTypes.length ||
      preview.refusal ? (
        <div
          data-slot='chart-problems'
          className='overflow-hidden rounded-lg border border-destructive/35'
        >
          <p className='bg-destructive/8 px-3 py-2 text-[0.8125rem] font-semibold text-destructive'>
            {t('accounting.chart.preview.problemsTitle', { count: errors })}
          </p>
          <ul aria-label={t('accounting.chart.preview.problems')}>
            {preview.problems.map((item) => (
              <li
                key={`${item.line}-${item.code}-${item.value ?? ''}`}
                className='grid gap-x-3 gap-y-1 border-t px-3 py-2.5 text-sm @[640px]/settings:grid-cols-[4rem_minmax(0,1fr)_auto]'
              >
                <span className='text-[0.8125rem] text-muted-foreground tabular-nums'>
                  {t('accounting.chart.preview.lineShort', { line: item.line })}
                </span>
                <span className='min-w-0 break-words'>
                  {t(`accounting.chart.preview.problem.${item.code}`, {
                    account: item.account,
                    value: item.value ?? '',
                  })}
                </span>
                {item.line !== null ? (
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    className='w-fit text-primary pointer-coarse:h-11'
                    onClick={() => onPick(item.line)}
                  >
                    {t('accounting.chart.preview.viewInTree')}
                  </Button>
                ) : null}
              </li>
            ))}
            {preview.missingRoots.length ? (
              <li className='border-t px-3 py-2.5 text-sm'>
                {t('accounting.chart.preview.missingRoots', {
                  list: preview.missingRoots.map(rootLabel).join(', '),
                })}
              </li>
            ) : null}
            {preview.missingTypes.length ? (
              <li className='border-t px-3 py-2.5 text-sm'>
                {t('accounting.chart.preview.missingTypes', {
                  list: preview.missingTypes.map(typeLabel).join(', '),
                })}
              </li>
            ) : null}
            {preview.refusal ? (
              <li className='border-t px-3 py-2.5 text-sm break-words'>
                {preview.refusal}
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
      {preview.notes.length ? (
        <ul className='flex flex-col gap-1 text-[0.8125rem] text-muted-foreground'>
          {preview.notes.map((item) => (
            <li key={`${item.line}-${item.code}`}>
              {t(`accounting.chart.preview.note.${item.code}`, {
                line: item.line,
                account: item.account,
              })}
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </div>
  );
}
