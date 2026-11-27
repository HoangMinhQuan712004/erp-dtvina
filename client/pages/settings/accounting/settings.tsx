import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';

import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { useErrorWords } from './words.js';
import { Field, RoleField, Section, SwitchRow, TextInput } from './form.js';

type Draft = Record<string, string | boolean | number | null>;

/** The Checks of accounts_settings.json that stage 1 carries, grouped as the form groups them. */
const CHECK_GROUPS: readonly {
  readonly title: string;
  readonly checks: readonly string[];
}[] = [
  {
    title: 'invoicing',
    checks: [
      'checkSupplierInvoiceUniqueness',
      'unlinkPaymentOnCancellationOfInvoice',
      'confirmBeforeResettingPostingDate',
      'enableDiscountsAndMargin',
    ],
  },
  {
    title: 'taxes',
    checks: [
      'addTaxesFromItemTaxTemplate',
      'addTaxesFromTaxesAndChargesTemplate',
      'bookTaxDiscountLoss',
      'roundRowWiseTax',
    ],
  },
  {
    title: 'reports',
    checks: [
      'showBalanceInCoa',
      'mergeSimilarAccountHeads',
      'ignoreIsOpeningCheckForReporting',
      'previewMode',
      'enableImmutableLedger',
    ],
  },
  { title: 'credit', checks: ['enableOverdueBillingThreshold'] },
];

const asText = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

/** System settings → Kế toán → Thiết lập (Accounts Settings, stage 1). */
export default function AccountingSettingsPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const words = useErrorWords();
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: Draft }>('accounting/settings');
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ field?: string; text: string }>();
  const current = request.data?.data;
  const value = (name: string) =>
    name in draft ? draft[name]! : (current?.[name] ?? null);
  const set = (name: string, next: string | boolean | number | null) =>
    setDraft((now) => ({ ...now, [name]: next }));
  const dirty = Object.keys(draft).length > 0;
  const label = (name: string) => t(`accounting.settings.fields.${name}`);

  const save = async () => {
    const json: Record<string, unknown> = {};
    for (const [name, next] of Object.entries(draft)) {
      if (name.endsWith('RemarksLength')) json[name] = Number(next || 0);
      else json[name] = next === '' ? null : next;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      await api.request({ path: 'accounting/settings', method: 'PUT', json });
      setDraft({});
      request.reload();
      toaster.show({ type: 'success', title: t('accounting.saved') });
    } catch (error) {
      const field = (error as { fieldViolations?: { field: string }[] })
        ?.fieldViolations?.[0]?.field;
      setProblem({ ...(field ? { field } : {}), text: words(error) });
    } finally {
      setSaving(false);
    }
  };

  const number = (name: string) => (
    <Field
      key={name}
      id={`settings-${name}`}
      label={label(name)}
      hint={t(`accounting.settings.hints.${name}`)}
    >
      <TextInput
        id={`settings-${name}`}
        inputMode='numeric'
        value={asText(value(name))}
        disabled={!canUpdate}
        onChange={(next) => set(name, next.replace(/\D/gu, ''))}
      />
    </Field>
  );

  return (
    <SettingsModulePage
      title={t('accounting.settings.title')}
      description={t('accounting.settings.description')}
    >
      <SettingsError error={request.error} retry={request.reload} />
      {!current && !request.error ? <Loading /> : null}
      {current ? (
        <form
          className='flex max-w-3xl flex-col gap-8'
          onSubmit={(event) => {
            event.preventDefault();
            if (dirty && canUpdate) void save();
          }}
        >
          {CHECK_GROUPS.map((group) => (
            <Section
              key={group.title}
              title={t(`accounting.settings.groups.${group.title}`)}
            >
              {group.checks.map((name) => (
                <div key={name} className='flex flex-col gap-1.5 sm:col-span-2'>
                  <SwitchRow
                    id={`settings-${name}`}
                    label={label(name)}
                    hint={t(`accounting.settings.hints.${name}`)}
                    checked={value(name) === true}
                    disabled={!canUpdate}
                    onChange={(next) => set(name, next)}
                  />
                  {problem?.field === name ? (
                    <p className='text-sm text-destructive'>{problem.text}</p>
                  ) : null}
                </div>
              ))}
              {group.title === 'credit' ? (
                <>
                  <Field
                    id='settings-bypass'
                    label={label('roleAllowedToBypassOverdueBilling')}
                    error={
                      problem?.field === 'roleAllowedToBypassOverdueBilling'
                        ? problem.text
                        : undefined
                    }
                  >
                    <RoleField
                      id='settings-bypass'
                      value={asText(value('roleAllowedToBypassOverdueBilling'))}
                      disabled={!canUpdate}
                      onChange={(next) =>
                        set('roleAllowedToBypassOverdueBilling', next)
                      }
                    />
                  </Field>
                  <Field
                    id='settings-creditController'
                    label={label('creditController')}
                    error={
                      problem?.field === 'creditController'
                        ? problem.text
                        : undefined
                    }
                  >
                    <RoleField
                      id='settings-creditController'
                      value={asText(value('creditController'))}
                      disabled={!canUpdate}
                      onChange={(next) => set('creditController', next)}
                    />
                  </Field>
                </>
              ) : null}
            </Section>
          ))}
          <Section title={t('accounting.settings.groups.display')}>
            {number('generalLedgerRemarksLength')}
            {number('receivablePayableRemarksLength')}
            <Field
              id='settings-ageing'
              label={label('defaultAgeingRange')}
              hint={t('accounting.settings.hints.defaultAgeingRange')}
              error={
                problem?.field === 'defaultAgeingRange'
                  ? problem.text
                  : undefined
              }
            >
              <TextInput
                id='settings-ageing'
                value={asText(value('defaultAgeingRange'))}
                disabled={!canUpdate}
                onChange={(next) => set('defaultAgeingRange', next)}
              />
            </Field>
          </Section>
          {problem && !problem.field ? (
            <p className='text-sm text-destructive'>{problem.text}</p>
          ) : null}
          {canUpdate ? (
            <PendingButton
              type='submit'
              busy={saving}
              disabled={!dirty}
              className='self-start'
            >
              {t('accounting.save')}
            </PendingButton>
          ) : null}
        </form>
      ) : null}
    </SettingsModulePage>
  );
}
