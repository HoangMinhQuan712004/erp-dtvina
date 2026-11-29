import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { History, Plug, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';

import {
  GroupIndex,
  ReadOnlyValue,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
  SwitchSettingRow,
  type GroupIndexItem,
} from '#components/settings-form';
import { PendingButton } from '#components/pending-button';
import { Textarea } from '#components/ui/textarea';

import { forgetCurrencies } from '../../../hooks/use-currencies.js';
import { ChoiceField, TextInput } from './form.js';
import { FormFrame } from './form-frame.js';
import { AccountingSettingsPage } from './frame.js';
import { asText, useAccountingForm } from './use-form.js';

/** The providers `SOURCE_PROVIDERS` of the server lists; only `Custom` lets the person write the parameters (currency_exchange_settings.js). */
const PROVIDERS = [
  'frankfurter.dev',
  'exchangerate.host',
  'frankfurter.dev - v2',
  'Custom',
] as const;

interface Pair {
  readonly key: string;
  readonly value?: string;
}

interface Run {
  readonly runDate: string;
  readonly fromCurrency: string;
  readonly toCurrency: string;
  readonly status: string;
  readonly reason: string | null;
  readonly updatedAt: string;
}

/** The parameters as lines of "khoá = giá trị", the result path as lines of keys: what the Custom source's two tables hold. */
const paramsText = (rows: unknown): string =>
  Array.isArray(rows)
    ? (rows as Pair[]).map((row) => `${row.key} = ${row.value ?? ''}`).join('\n')
    : '';
const pathText = (rows: unknown): string =>
  Array.isArray(rows) ? (rows as Pair[]).map((row) => row.key).join('\n') : '';
const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/**
 * System settings → Kế toán → Tỷ giá (docs/design/accounting-fields/gd3-ngoai-te.md, 2; ERPNext Currency Exchange Settings): where
 * the rate of a pair comes from when no rate is saved for the day. Off by default (rates are typed by hand); "Lấy tỷ giá ngay" runs
 * the daily fetch at once; the last fetches are listed under it. A rate typed by hand is never overwritten.
 */
export default function AccountingFxSourcePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const form = useAccountingForm(
    'accounting/exchangeRateSource',
    (draft) => {
      const json: Record<string, unknown> = {};
      for (const [name, next] of Object.entries(draft)) {
        if (name === 'reqParamsText')
          json.reqParams = linesOf(String(next ?? '')).map((line) => {
            const at = line.indexOf('=');
            return at < 0
              ? { key: line, value: '' }
              : {
                  key: line.slice(0, at).trim(),
                  value: line.slice(at + 1).trim(),
                };
          });
        else if (name === 'resultKeyText')
          json.resultKey = linesOf(String(next ?? '')).map((key) => ({ key }));
        else json[name] = next === '' ? null : next;
      }
      return json;
    },
    {
      tab: t('accounting.fx.tab'),
      groupOf: () => t('accounting.fx.source.title'),
    },
  );
  const { current, canUpdate, value, set, error } = form;
  const provider = asText(value('serviceProvider')) || 'frankfurter.dev';
  const custom = provider === 'Custom';
  const off = value('disabled') !== false;
  const text = (name: string, derived: string): string =>
    name in form.draft ? asText(form.draft[name]) : derived;
  const savedProvider = asText(current?.serviceProvider);

  const [runs, setRuns] = useState<readonly Run[]>();
  const [fetching, setFetching] = useState(false);
  const [outcome, setOutcome] = useState<{
    readonly written: number;
    readonly skipped: number;
    readonly failed: number;
    readonly off: boolean;
  }>();
  const [problem, setProblem] = useState<string>();
  const loadRuns = useCallback(() => {
    void api
      .request<{ data: Run[] }>({ path: 'accounting/exchangeRateSource/runs' })
      .then(
        (reply) => setRuns(reply.data),
        () => setRuns([]),
      );
  }, [api]);
  useEffect(loadRuns, [loadRuns]);

  const fetchNow = async (): Promise<void> => {
    setFetching(true);
    setProblem(undefined);
    try {
      const reply = await api.request<{
        data: { written: number; skipped: number; failed: number };
      }>({ path: 'accounting/exchangeRateSource/fetch', method: 'POST' });
      setOutcome({ ...reply.data, off: current?.disabled !== false });
      forgetCurrencies();
      loadRuns();
    } catch {
      setProblem(t('accounting.fx.fetch.failed'));
    } finally {
      setFetching(false);
    }
  };

  const options = PROVIDERS.map((key) => ({
    value: key,
    label: t(`accounting.fx.providers.${key}`),
  }));
  const dayFormat = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const dayText = (iso: string): string =>
    dayFormat.format(new Date(`${iso}T00:00:00`));
  const indexItems: GroupIndexItem[] = [
    {
      id: 'fx-group-source',
      tone: 'teal',
      icon: Plug,
      title: t('accounting.fx.source.short'),
      count: off ? t('accounting.fx.off') : t('accounting.fx.on'),
      ...(form.changedFields.length
        ? { changed: form.changedFields.length }
        : {}),
    },
    {
      id: 'fx-group-runs',
      tone: 'slate',
      icon: History,
      title: t('accounting.fx.runs.short'),
      count: String(runs?.length ?? 0),
    },
  ];

  return (
    <AccountingSettingsPage>
      <FormFrame form={form}>
        {current ? (
          <SettingsLayout
            index={
              <GroupIndex
                groups={indexItems}
                footer={t('accounting.fx.footerIndex')}
              />
            }
          >
            <SettingsGroup
              id='fx-group-source'
              tone='teal'
              icon={Plug}
              title={t('accounting.fx.source.title')}
              description={t('accounting.fx.source.description')}
            >
              <SwitchSettingRow
                id='disabled'
                controlId='fx-enabled'
                label={t('accounting.fx.labels.enabled')}
                hint={t('accounting.fx.hints.enabled')}
                checked={!off}
                readOnly={!canUpdate}
                changed={form.changed('disabled')}
                previous={
                  current.disabled === false
                    ? t('settingsForm.yes')
                    : t('settingsForm.no')
                }
                error={error('disabled')}
                onChange={(next) => set('disabled', !next)}
              />
              <SettingRow
                id='serviceProvider'
                controlId='fx-provider'
                label={t('accounting.fx.labels.serviceProvider')}
                hint={t('accounting.fx.hints.serviceProvider')}
                changed={form.changed('serviceProvider')}
                previous={
                  savedProvider
                    ? t(`accounting.fx.providers.${savedProvider}`)
                    : undefined
                }
                error={error('serviceProvider')}
                control={
                  canUpdate ? (
                    <ChoiceField
                      id='fx-provider'
                      label={t('accounting.fx.labels.serviceProvider')}
                      value={provider}
                      options={options}
                      onChange={(next) => set('serviceProvider', next)}
                    />
                  ) : (
                    <ReadOnlyValue>
                      {t(`accounting.fx.providers.${provider}`)}
                    </ReadOnlyValue>
                  )
                }
              />
              <SettingRow
                id='apiEndpoint'
                controlId='fx-endpoint'
                label={t('accounting.fx.labels.apiEndpoint')}
                hint={t(
                  custom
                    ? 'accounting.fx.hints.apiEndpointCustom'
                    : 'accounting.fx.hints.apiEndpoint',
                )}
                changed={form.changed('apiEndpoint')}
                error={error('apiEndpoint')}
                control={
                  canUpdate && custom ? (
                    <TextInput
                      id='fx-endpoint'
                      value={asText(value('apiEndpoint'))}
                      invalid={error('apiEndpoint') !== undefined}
                      onChange={(next) => set('apiEndpoint', next)}
                    />
                  ) : (
                    <ReadOnlyValue empty={t('accounting.company.unset')}>
                      {asText(current.apiEndpoint) || undefined}
                    </ReadOnlyValue>
                  )
                }
              />
              {provider === 'exchangerate.host' ? (
                <SettingRow
                  id='accessKey'
                  controlId='fx-access-key'
                  label={t('accounting.fx.labels.accessKey')}
                  hint={
                    current.hasAccessKey === true
                      ? t('accounting.fx.hints.accessKeySet')
                      : t('accounting.fx.hints.accessKey')
                  }
                  changed={form.changed('accessKey')}
                  error={error('accessKey')}
                  control={
                    canUpdate ? (
                      <TextInput
                        id='fx-access-key'
                        value={asText(value('accessKey'))}
                        invalid={error('accessKey') !== undefined}
                        onChange={(next) => set('accessKey', next)}
                      />
                    ) : (
                      <ReadOnlyValue empty={t('accounting.company.unset')}>
                        {current.hasAccessKey === true
                          ? t('accounting.fx.keySet')
                          : undefined}
                      </ReadOnlyValue>
                    )
                  }
                />
              ) : null}
              <SettingRow
                id='reqParams'
                controlId='fx-params'
                label={t('accounting.fx.labels.reqParams')}
                hint={t(
                  custom
                    ? 'accounting.fx.hints.reqParamsCustom'
                    : 'accounting.fx.hints.reqParams',
                )}
                changed={form.changed('reqParamsText')}
                error={error('reqParams')}
                control={
                  canUpdate && custom ? (
                    <Textarea
                      id='fx-params'
                      rows={3}
                      className='pointer-coarse:min-h-11'
                      value={text('reqParamsText', paramsText(current.reqParams))}
                      onChange={(event) =>
                        set('reqParamsText', event.target.value)
                      }
                    />
                  ) : (
                    <ReadOnlyValue empty={t('accounting.company.unset')}>
                      {paramsText(current.reqParams) ? (
                        <span className='whitespace-pre-line'>
                          {paramsText(current.reqParams)}
                        </span>
                      ) : undefined}
                    </ReadOnlyValue>
                  )
                }
              />
              <SettingRow
                id='resultKey'
                controlId='fx-result'
                label={t('accounting.fx.labels.resultKey')}
                hint={t(
                  custom
                    ? 'accounting.fx.hints.resultKeyCustom'
                    : 'accounting.fx.hints.resultKey',
                )}
                changed={form.changed('resultKeyText')}
                error={error('resultKey')}
                control={
                  canUpdate && custom ? (
                    <Textarea
                      id='fx-result'
                      rows={3}
                      className='pointer-coarse:min-h-11'
                      value={text('resultKeyText', pathText(current.resultKey))}
                      onChange={(event) =>
                        set('resultKeyText', event.target.value)
                      }
                    />
                  ) : (
                    <ReadOnlyValue empty={t('accounting.company.unset')}>
                      {pathText(current.resultKey).split('\n').join(' › ') ||
                        undefined}
                    </ReadOnlyValue>
                  )
                }
              />
              <SettingRow
                id='fetchNow'
                label={t('accounting.fx.fetch.label')}
                hint={t(
                  off
                    ? 'accounting.fx.fetch.hintOff'
                    : 'accounting.fx.fetch.hint',
                )}
                note={
                  problem ? (
                    <span role='alert' className='text-destructive'>
                      {problem}
                    </span>
                  ) : outcome ? (
                    <span role='status' data-slot='fx-fetch-result'>
                      {outcome.off
                        ? t('accounting.fx.fetch.resultOff')
                        : t('accounting.fx.fetch.result', {
                            written: outcome.written,
                            skipped: outcome.skipped,
                            failed: outcome.failed,
                          })}
                    </span>
                  ) : undefined
                }
                control={
                  <PendingButton
                    type='button'
                    variant='outline'
                    className='w-fit pointer-coarse:min-h-11'
                    busy={fetching}
                    disabled={!canUpdate || form.dirty}
                    onClick={() => void fetchNow()}
                  >
                    <RefreshCw aria-hidden />
                    {t('accounting.fx.fetch.button')}
                  </PendingButton>
                }
              />
            </SettingsGroup>
            <SettingsGroup
              id='fx-group-runs'
              tone='slate'
              icon={History}
              title={t('accounting.fx.runs.title')}
              description={t('accounting.fx.runs.description')}
            >
              {runs && runs.length > 0 ? (
                <div className='overflow-x-auto'>
                  <table
                    data-slot='fx-runs'
                    className='w-full min-w-[34rem] border-collapse text-sm'
                  >
                    <thead>
                      <tr className='text-left text-muted-foreground'>
                        <th className='border-r border-border px-3 py-2 font-medium'>
                          {t('accounting.fx.runs.day')}
                        </th>
                        <th className='border-r border-border px-3 py-2 font-medium'>
                          {t('accounting.fx.runs.pair')}
                        </th>
                        <th className='border-r border-border px-3 py-2 font-medium'>
                          {t('accounting.fx.runs.status')}
                        </th>
                        <th className='px-3 py-2 font-medium'>
                          {t('accounting.fx.runs.reason')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.map((run) => (
                        <tr
                          key={`${run.runDate}-${run.fromCurrency}-${run.toCurrency}`}
                          className='border-t border-border'
                        >
                          <td className='border-r border-border px-3 py-2 whitespace-nowrap tabular-nums'>
                            {dayText(run.runDate)}
                          </td>
                          <td className='border-r border-border px-3 py-2 whitespace-nowrap'>
                            {run.fromCurrency} › {run.toCurrency}
                          </td>
                          <td className='border-r border-border px-3 py-2 whitespace-nowrap'>
                            {t(`accounting.fx.runs.states.${run.status}`, {
                              defaultValue: run.status,
                            })}
                          </td>
                          <td className='px-3 py-2'>{run.reason ?? ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className='px-4 py-3 text-sm text-muted-foreground'>
                  {t('accounting.fx.runs.empty')}
                </p>
              )}
            </SettingsGroup>
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </AccountingSettingsPage>
  );
}
