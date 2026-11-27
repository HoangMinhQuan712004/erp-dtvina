import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { useSubmissions } from '#hooks/use-submissions';

import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { useErrorWords } from './words.js';

interface Template {
  readonly key: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly accounts: number;
}
interface LoadResult {
  readonly accounts: number;
  readonly costCenters: number;
  readonly defaultsSet: readonly string[];
  readonly defaultsMissing: readonly string[];
}

/**
 * System settings → Kế toán → Sơ đồ tài khoản: loads a shipped chart or a CSV or Excel file of the importer's eight
 * columns. Loading replaces every account and cost centre, so it asks first and is refused once there are entries.
 */
export default function AccountingChartPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const words = useErrorWords();
  const submissions = useSubmissions();
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: Template[] }>('accounting/charts');
  const [busy, setBusy] = useState<string>();
  const [confirm, setConfirm] = useState<string>();
  const [result, setResult] = useState<LoadResult>();
  const [problem, setProblem] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  const run = async (
    target: string,
    send: (key: string, signal: AbortSignal) => Promise<{ data: LoadResult }>,
  ) => {
    setBusy(target);
    setProblem(undefined);
    setResult(undefined);
    try {
      const sent = await submissions.run(target, '', { target }, send);
      if (sent) {
        setResult(sent.data);
        toaster.show({ type: 'success', title: t('accounting.chart.loaded') });
      }
    } catch (error) {
      setProblem(words(error));
    } finally {
      setBusy(undefined);
      setConfirm(undefined);
    }
  };
  const loadTemplate = (key: string) =>
    run(`template:${key}`, (idempotency, signal) =>
      api.request<{ data: LoadResult }>({
        path: 'accounting/charts/load',
        method: 'POST',
        json: { template: key },
        headers: { 'Idempotency-Key': idempotency },
        signal,
      }),
    );
  const upload = (chosen: File) =>
    run('file', (idempotency, signal) => {
      const body = new FormData();
      body.set('file', chosen);
      return api.request<{ data: LoadResult }>({
        path: 'accounting/charts/upload',
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotency },
        signal,
      });
    });

  const templates = request.data?.data;
  return (
    <SettingsModulePage
      title={t('accounting.chart.title')}
      description={t('accounting.chart.description')}
    >
      <SettingsError error={request.error} retry={request.reload} />
      {!templates && !request.error ? <Loading /> : null}
      {templates ? (
        <div className='flex max-w-3xl flex-col gap-6'>
          <p className='text-sm text-muted-foreground'>
            {t('accounting.chart.warning')}
          </p>
          <section className='flex flex-col gap-3'>
            <h2 className='text-base font-semibold'>
              {t('accounting.chart.templates')}
            </h2>
            {templates.length === 0 ? (
              <p className='text-sm text-muted-foreground'>
                {t('accounting.chart.noTemplates')}
              </p>
            ) : null}
            {templates.map((template) => (
              <div
                key={template.key}
                className='flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3'
              >
                <div className='flex min-w-0 flex-col'>
                  <span className='font-medium'>{template.name}</span>
                  <span className='text-sm text-muted-foreground'>
                    {t('accounting.chart.accountCount', {
                      count: template.accounts,
                    })}
                  </span>
                </div>
                {canUpdate ? (
                  confirm === template.key ? (
                    <div className='flex items-center gap-2'>
                      <PendingButton
                        busy={busy === `template:${template.key}`}
                        onClick={() => void loadTemplate(template.key)}
                      >
                        {t('accounting.chart.confirm')}
                      </PendingButton>
                      <Button
                        variant='outline'
                        disabled={busy !== undefined}
                        onClick={() => setConfirm(undefined)}
                      >
                        {t('accounting.cancel')}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant='outline'
                      disabled={busy !== undefined}
                      onClick={() => setConfirm(template.key)}
                    >
                      {t('accounting.chart.load')}
                    </Button>
                  )
                ) : null}
              </div>
            ))}
          </section>
          {canUpdate ? (
            <section className='flex flex-col gap-3'>
              <h2 className='text-base font-semibold'>
                {t('accounting.chart.fromFile')}
              </h2>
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
                  if (chosen) void upload(chosen);
                }}
              />
              <PendingButton
                busy={busy === 'file'}
                disabled={busy !== undefined}
                variant='outline'
                className='self-start'
                onClick={() => fileRef.current?.click()}
              >
                {t('accounting.chart.chooseFile')}
              </PendingButton>
            </section>
          ) : null}
          {problem ? (
            <p
              role='alert'
              className='whitespace-pre-line text-sm text-destructive'
            >
              {problem}
            </p>
          ) : null}
          {result ? (
            <div className='flex flex-col gap-1 rounded-lg border p-3 text-sm'>
              <span>
                {t('accounting.chart.result', {
                  accounts: result.accounts,
                  costCenters: result.costCenters,
                })}
              </span>
              {result.defaultsMissing.length ? (
                <span className='text-muted-foreground'>
                  {t('accounting.chart.defaultsMissing', {
                    list: result.defaultsMissing.join(', '),
                  })}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </SettingsModulePage>
  );
}
