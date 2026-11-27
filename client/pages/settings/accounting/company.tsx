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
import {
  AccountPicker,
  ChoiceField,
  DateField,
  Field,
  RoleField,
  Section,
  SwitchRow,
  TextInput,
} from './form.js';

type Draft = Record<string, string | boolean | null>;

/** The company's accounts, in the order ERPNext's form lists them (company.json, "Default Accounts"). */
const ACCOUNT_FIELDS = [
  'defaultBankAccount',
  'defaultCashAccount',
  'defaultReceivableAccount',
  'defaultPayableAccount',
  'defaultIncomeAccount',
  'defaultExpenseAccount',
  'defaultDiscountAccount',
  'writeOffAccount',
  'bankChargesAccount',
  'roundOffAccount',
  'roundOffForOpening',
  'defaultAdvanceReceivedAccount',
  'defaultAdvancePaidAccount',
] as const;
const COST_CENTER_FIELDS = ['costCenter', 'roundOffCostCenter'] as const;
const RECONCILIATION = [
  'advancePaymentDate',
  'oldestOfInvoiceOrAdvance',
  'reconciliationDate',
] as const;

const asText = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

/** System settings → Kế toán → Công ty (docs/design/accounting-fields/khai-bao.md, Company). */
export default function AccountingCompanyPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const words = useErrorWords();
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: Draft }>('accounting/company');
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ field?: string; text: string }>();
  const current = request.data?.data;
  const value = (name: string): string | boolean | null =>
    name in draft ? draft[name]! : (current?.[name] ?? null);
  const set = (name: string, next: string | boolean | null) =>
    setDraft((now) => ({ ...now, [name]: next }));
  const dirty = Object.keys(draft).length > 0;
  const label = (name: string) => t(`accounting.company.fields.${name}`);

  const save = async () => {
    const json: Record<string, unknown> = {};
    for (const [name, next] of Object.entries(draft)) {
      if (name === 'creditLimit')
        json[name] = next === '' || next === null ? null : Number(next);
      else json[name] = next === '' ? null : next;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      await api.request({ path: 'accounting/company', method: 'PUT', json });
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

  const text = (name: string, extra?: { numeric?: boolean }) => (
    <Field
      key={name}
      id={`company-${name}`}
      label={label(name)}
      error={problem?.field === name ? problem.text : undefined}
    >
      <TextInput
        id={`company-${name}`}
        value={asText(value(name))}
        disabled={!canUpdate}
        {...(extra?.numeric ? { inputMode: 'decimal' as const } : {})}
        onChange={(next) => set(name, next)}
      />
    </Field>
  );
  const picker = (
    name: string,
    kind: 'account' | 'costCenter' | 'paymentTermsTemplate',
  ) => (
    <Field
      key={name}
      id={`company-${name}`}
      label={label(name)}
      error={problem?.field === name ? problem.text : undefined}
    >
      <AccountPicker
        id={`company-${name}`}
        kind={kind}
        label={label(name)}
        value={(value(name) as string | null) || null}
        disabled={!canUpdate}
        onChange={(next) => set(name, next)}
      />
    </Field>
  );

  return (
    <SettingsModulePage
      title={t('accounting.company.title')}
      description={t('accounting.company.description')}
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
          <Section title={t('accounting.company.sections.identity')}>
            {text('companyName')}
            {text('taxId')}
            {text('defaultCurrency')}
          </Section>
          <Section title={t('accounting.company.sections.chart')}>
            <Field id='company-chart' label={label('chartOfAccounts')}>
              <p className='text-sm'>
                {asText(current.chartOfAccounts) ||
                  t('accounting.company.chartNone')}
              </p>
            </Field>
          </Section>
          <Section title={t('accounting.company.sections.accounts')}>
            {ACCOUNT_FIELDS.map((name) => picker(name, 'account'))}
            {COST_CENTER_FIELDS.map((name) => picker(name, 'costCenter'))}
          </Section>
          <Section title={t('accounting.company.sections.credit')}>
            {text('creditLimit', { numeric: true })}
            {picker('paymentTerms', 'paymentTermsTemplate')}
          </Section>
          <Section title={t('accounting.company.sections.advance')}>
            <SwitchRow
              id='company-bookAdvance'
              label={label('bookAdvancePaymentsInSeparatePartyAccount')}
              checked={
                value('bookAdvancePaymentsInSeparatePartyAccount') === true
              }
              disabled={!canUpdate}
              onChange={(next) =>
                set('bookAdvancePaymentsInSeparatePartyAccount', next)
              }
            />
            <SwitchRow
              id='company-reconcileOnAdvance'
              label={label('reconcileOnAdvancePaymentDate')}
              checked={value('reconcileOnAdvancePaymentDate') === true}
              disabled={!canUpdate}
              onChange={(next) => set('reconcileOnAdvancePaymentDate', next)}
            />
            <Field
              id='company-reconciliation'
              label={label('reconciliationTakesEffectOn')}
            >
              <ChoiceField
                id='company-reconciliation'
                value={asText(value('reconciliationTakesEffectOn'))}
                disabled={!canUpdate}
                options={RECONCILIATION.map((option) => ({
                  value: option,
                  label: t(`accounting.company.reconciliation.${option}`),
                }))}
                onChange={(next) => set('reconciliationTakesEffectOn', next)}
              />
            </Field>
          </Section>
          <Section title={t('accounting.company.sections.frozen')}>
            <Field
              id='company-frozenTill'
              label={label('accountsFrozenTillDate')}
              hint={t('accounting.company.frozenHint')}
            >
              <DateField
                id='company-frozenTill'
                label={label('accountsFrozenTillDate')}
                value={asText(value('accountsFrozenTillDate'))}
                disabled={!canUpdate}
                onChange={(next) => set('accountsFrozenTillDate', next)}
              />
            </Field>
            <Field
              id='company-frozenRole'
              label={label('roleAllowedForFrozenEntries')}
              error={
                problem?.field === 'roleAllowedForFrozenEntries'
                  ? problem.text
                  : undefined
              }
            >
              <RoleField
                id='company-frozenRole'
                value={asText(value('roleAllowedForFrozenEntries'))}
                disabled={!canUpdate}
                onChange={(next) => set('roleAllowedForFrozenEntries', next)}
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
