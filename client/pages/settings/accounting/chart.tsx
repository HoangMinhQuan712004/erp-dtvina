import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Download } from 'lucide-react';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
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
import { useSubmissions } from '#hooks/use-submissions';
import { cn } from 'cn';

import { useCatalogLinks } from '../../catalogs/links.js';
import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { ChartPreviewTree, type PreviewAccount } from './chart-preview-tree.js';
import { ChoiceField } from './form.js';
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

/**
 * System settings → Kế toán → Sơ đồ tài khoản (docs/design/accounting-ui.md, section 3): build the chart of accounts from
 * a template shipped with the app or from a CSV or Excel file, after a preview that writes nothing and lists every problem
 * with its line. Loading replaces every account and cost centre, so it asks first, and it is not offered once there are
 * entries (company.py `check_if_transactions_exist`).
 */
export default function AccountingChartPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const words = useErrorWords();
  const submissions = useSubmissions();
  const links = useCatalogLinks('accounting');
  const accountsPath = links.listPath('account');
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
  const [preview, setPreview] = useState<Preview>();
  const [previewId, setPreviewId] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [target, setTarget] = useState<{ line: number; nonce: number }>();
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LoadResult>();
  const [problem, setProblem] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);

  const templates = templatesRequest.data?.data;
  const status = statusRequest.data?.data;
  const chosenTemplate = templateKey || templates?.[0]?.key || '';
  const ready =
    source === 'template' ? chosenTemplate !== '' : file !== undefined;

  const change = (action: () => void) => {
    action();
    setPreview(undefined);
    setProblem(undefined);
    setResult(undefined);
  };

  const runPreview = async () => {
    setPreviewing(true);
    setProblem(undefined);
    setResult(undefined);
    try {
      let reply: { data: Preview };
      if (source === 'template')
        reply = await api.request<{ data: Preview }>({
          path: 'accounting/charts/preview',
          method: 'POST',
          json: { template: chosenTemplate },
        });
      else {
        const body = new FormData();
        body.set('file', file!);
        reply = await api.request<{ data: Preview }>({
          path: 'accounting/charts/preview-upload',
          method: 'POST',
          body,
        });
      }
      setPreview(reply.data);
      setPreviewId((id) => id + 1);
      setTarget(undefined);
    } catch (error) {
      setPreview(undefined);
      setProblem(words(error));
    } finally {
      setPreviewing(false);
    }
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
    treeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const chartName =
    status?.chartOfAccounts &&
    (templates?.find((item) => item.key === status.chartOfAccounts)?.name ??
      status.chartOfAccounts);
  const column = (name: string) => t(`accounting.company.fields.${name}`);

  return (
    <SettingsModulePage
      title={t('accounting.chart.title')}
      description={t('accounting.chart.description')}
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
        <Loading />
      ) : null}
      {templates && status ? (
        <div className='flex max-w-3xl flex-col gap-6'>
          <section
            data-slot='chart-status'
            className='flex flex-col gap-1 rounded-lg border p-3 text-sm'
          >
            <span className='font-medium'>
              {status.accounts === 0
                ? t('accounting.chart.status.none')
                : status.hasEntries
                  ? t('accounting.chart.status.withEntries', {
                      count: status.accounts,
                    })
                  : t('accounting.chart.status.noEntries', {
                      count: status.accounts,
                    })}
            </span>
            {chartName ? (
              <span className='text-muted-foreground'>
                {t('accounting.chart.status.from', { name: chartName })}
              </span>
            ) : null}
            {status.hasEntries ? null : status.accounts > 0 && canUpdate ? (
              <span className='text-muted-foreground'>
                {t('accounting.chart.status.replace')}
              </span>
            ) : null}
          </section>

          {status.hasEntries ? (
            <section className='flex flex-col items-start gap-3'>
              <p className='text-sm'>{t('accounting.chart.locked')}</p>
              {accountsPath ? (
                <Button render={<Link to={accountsPath} />} variant='outline'>
                  {t('accounting.chart.openAccounts')}
                </Button>
              ) : null}
            </section>
          ) : canUpdate ? (
            <>
              <RadioGroup
                value={source}
                onValueChange={(next) =>
                  change(() => setSource(next as Source))
                }
                aria-label={t('accounting.chart.sourceLabel')}
                className='gap-3'
              >
                <div
                  className={cn(
                    'flex flex-col gap-3 rounded-lg border p-3',
                    source === 'template' && 'border-primary',
                  )}
                >
                  <label className='flex min-h-9 items-center gap-3 text-sm font-medium pointer-coarse:min-h-11'>
                    <RadioGroupItem value='template' />
                    {t('accounting.chart.fromTemplate')}
                  </label>
                  {source === 'template' ? (
                    templates.length === 0 ? (
                      <p className='text-sm text-muted-foreground'>
                        {t('accounting.chart.noTemplates')}
                      </p>
                    ) : (
                      <ChoiceField
                        id='chart-template'
                        label={t('accounting.chart.fromTemplate')}
                        value={chosenTemplate}
                        options={templates.map((item) => ({
                          value: item.key,
                          label: `${item.name} (${t('accounting.chart.accountCount', { count: item.accounts })})`,
                        }))}
                        onChange={(next) => change(() => setTemplateKey(next))}
                      />
                    )
                  ) : null}
                </div>
                <div
                  className={cn(
                    'flex flex-col gap-3 rounded-lg border p-3',
                    source === 'file' && 'border-primary',
                  )}
                >
                  <label className='flex min-h-9 items-center gap-3 text-sm font-medium pointer-coarse:min-h-11'>
                    <RadioGroupItem value='file' />
                    {t('accounting.chart.fromFile')}
                  </label>
                  {source === 'file' ? (
                    <div className='flex flex-col gap-2'>
                      <p className='text-sm text-muted-foreground'>
                        {t('accounting.chart.fileHint')}
                      </p>
                      <input
                        ref={fileRef}
                        type='file'
                        accept='.csv,.xlsx'
                        className='sr-only'
                        aria-label={t('accounting.chart.fromFile')}
                        onChange={(event) => {
                          const chosen = event.target.files?.[0];
                          event.target.value = '';
                          if (chosen) change(() => setFile(chosen));
                        }}
                      />
                      <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
                        <Button
                          type='button'
                          variant='outline'
                          onClick={() => fileRef.current?.click()}
                        >
                          {file
                            ? t('accounting.chart.changeFile')
                            : t('accounting.chart.chooseFile')}
                        </Button>
                        {file ? (
                          <span className='min-w-0 break-all text-sm'>
                            {file.name}
                          </span>
                        ) : null}
                        <a
                          href='/api/accounting/charts/sample'
                          download
                          className='inline-flex min-h-9 items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11'
                        >
                          <Download aria-hidden className='size-4' />
                          {t('accounting.chart.sample')}
                        </a>
                      </div>
                    </div>
                  ) : null}
                </div>
              </RadioGroup>
              <div className='flex justify-end'>
                <PendingButton
                  busy={previewing}
                  disabled={!ready || loading}
                  onClick={() => void runPreview()}
                >
                  {t('accounting.chart.preview.run')}
                </PendingButton>
              </div>
            </>
          ) : null}

          {problem ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem}
            </p>
          ) : null}

          {preview && canUpdate && !status.hasEntries ? (
            <section
              data-slot='chart-preview'
              className='flex flex-col gap-4 border-t pt-4'
            >
              <PreviewSummary
                preview={preview}
                onPick={showProblem}
                column={column}
                rootLabel={rootLabel}
                typeLabel={typeLabel}
              />
              {preview.accounts.length ? (
                <div ref={treeRef} className='min-w-0'>
                  <ChartPreviewTree
                    key={previewId}
                    accounts={preview.accounts}
                    {...(target ? { target } : {})}
                    rootLabel={rootLabel}
                    typeLabel={typeLabel}
                  />
                </div>
              ) : null}
              <div className='flex justify-end'>
                <Button
                  disabled={!preview.ok || loading}
                  onClick={() => setAsking(true)}
                >
                  {t('accounting.chart.load')}
                </Button>
              </div>
            </section>
          ) : null}

          {result ? (
            <section
              data-slot='chart-result'
              className='flex flex-col items-start gap-2 rounded-lg border p-3 text-sm'
            >
              <span className='font-medium'>
                {t('accounting.chart.result', {
                  accounts: result.accounts,
                  costCenters: result.costCenters,
                })}
              </span>
              {result.defaultsSet.length ? (
                <span>
                  {t('accounting.chart.defaultsSet', {
                    list: result.defaultsSet.map(column).join(', '),
                  })}
                </span>
              ) : null}
              {result.defaultsMissing.length ? (
                <span className='text-muted-foreground'>
                  {t('accounting.chart.defaultsMissing', {
                    list: result.defaultsMissing.map(column).join(', '),
                  })}
                </span>
              ) : null}
              {accountsPath ? (
                <Button render={<Link to={accountsPath} />} variant='outline'>
                  {t('accounting.chart.openAccounts')}
                </Button>
              ) : null}
            </section>
          ) : null}
        </div>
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
              {t('accounting.chart.confirmTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('accounting.chart.confirmBody', {
                removed: status?.accounts ?? 0,
                created: preview?.accounts.length ?? 0,
              })}
              {preview?.defaults.length
                ? ` ${t('accounting.chart.confirmDefaults', {
                    list: preview.defaults
                      .map((item) => column(item.column))
                      .join(', '),
                  })}`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>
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
              {t('accounting.chart.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsModulePage>
  );
}

/** The count line, the problems (a click goes to the row), the notes and what the load would fill. */
function PreviewSummary({
  preview,
  onPick,
  column,
  rootLabel,
  typeLabel,
}: {
  readonly preview: Preview;
  readonly onPick: (line: number | null) => void;
  readonly column: (name: string) => string;
  readonly rootLabel: (value: string) => string;
  readonly typeLabel: (value: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const count =
    preview.problems.length +
    preview.missingRoots.length +
    preview.missingTypes.length +
    (preview.file ? 1 : 0) +
    (preview.refusal ? 1 : 0);
  return (
    <div className='flex flex-col gap-3'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
        <h2 className='text-base font-semibold'>
          {preview.file
            ? t('accounting.chart.preview.title')
            : t('accounting.chart.preview.count', {
                count: preview.accounts.length,
                roots: preview.roots,
              })}
        </h2>
        <span
          className={cn(
            'text-sm',
            count ? 'font-medium text-destructive' : 'text-muted-foreground',
          )}
        >
          {count
            ? t('accounting.chart.preview.problemCount', { count })
            : t('accounting.chart.preview.noProblem')}
        </span>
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
        <ul
          aria-label={t('accounting.chart.preview.problems')}
          className='flex flex-col divide-y rounded-lg border border-destructive/40'
        >
          {preview.problems.map((item) => (
            <li key={`${item.line}-${item.code}-${item.value ?? ''}`}>
              <button
                type='button'
                className='flex min-h-11 w-full items-baseline gap-3 px-3 py-2 text-left text-sm hover:bg-muted pointer-coarse:min-h-11'
                onClick={() => onPick(item.line)}
              >
                <span className='w-16 shrink-0 font-medium tabular-nums'>
                  {t('accounting.chart.preview.lineShort', { line: item.line })}
                </span>
                <span className='min-w-0 break-words'>
                  {t(`accounting.chart.preview.problem.${item.code}`, {
                    account: item.account,
                    value: item.value ?? '',
                  })}
                </span>
              </button>
            </li>
          ))}
          {preview.missingRoots.length ? (
            <li className='px-3 py-2 text-sm'>
              {t('accounting.chart.preview.missingRoots', {
                list: preview.missingRoots.map(rootLabel).join(', '),
              })}
            </li>
          ) : null}
          {preview.missingTypes.length ? (
            <li className='px-3 py-2 text-sm'>
              {t('accounting.chart.preview.missingTypes', {
                list: preview.missingTypes.map(typeLabel).join(', '),
              })}
            </li>
          ) : null}
          {preview.refusal ? (
            <li className='px-3 py-2 text-sm break-words'>{preview.refusal}</li>
          ) : null}
        </ul>
      ) : null}
      {preview.notes.length ? (
        <ul className='flex flex-col gap-1 text-sm text-muted-foreground'>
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
      {preview.ok && preview.defaults.length ? (
        <p className='text-sm text-muted-foreground'>
          {t('accounting.chart.preview.defaults', {
            list: preview.defaults
              .map(
                (item) =>
                  `${column(item.column)}: ${item.number ? `${item.number} ` : ''}${item.name}`,
              )
              .join('; '),
          })}
        </p>
      ) : null}
    </div>
  );
}
