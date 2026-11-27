import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import {
  AccountPicker,
  ChoiceField,
  Field,
  MoneyField,
  Section,
  SwitchRow,
  TextInput,
  type AccountFilter,
} from './form.js';
import { FormFrame } from './form-frame.js';
import { asText, useAccountingForm } from './use-form.js';

const RECONCILIATION = [
  'advancePaymentDate',
  'oldestOfInvoiceOrAdvance',
  'reconciliationDate',
] as const;

/**
 * The filter of each account field, as ERPNext's `setup_queries` (company.js 292 to 342) gives it; the values are the stored
 * keys of the account's use and root. A field with no entry takes any ledger account.
 */
const FILTERS: Readonly<Record<string, AccountFilter>> = {
  defaultReceivableAccount: {
    rootType: ['asset'],
    accountType: ['receivable'],
  },
  defaultPayableAccount: {
    rootType: ['liability'],
    accountType: ['payable'],
  },
  defaultIncomeAccount: { rootType: ['income'] },
  defaultExpenseAccount: { rootType: ['expense'] },
  writeOffAccount: { rootType: ['expense'] },
  bankChargesAccount: { rootType: ['expense'] },
  roundOffAccount: { rootType: ['expense', 'income'] },
  roundOffForOpening: {
    rootType: ['liability'],
    accountType: ['roundOffForOpening'],
  },
  defaultCashAccount: { accountType: ['cash'] },
  defaultBankAccount: { accountType: ['bank'] },
  defaultAdvanceReceivedAccount: {
    rootType: ['liability'],
    accountType: ['receivable'],
  },
  defaultAdvancePaidAccount: {
    rootType: ['asset'],
    accountType: ['payable'],
  },
};

interface Suggestion {
  readonly id: string;
  readonly number: string;
  readonly name: string;
}

/**
 * System settings → Kế toán → Công ty (docs/design/accounting-ui.md, section 3; docs/design/accounting-fields/khai-bao.md,
 * Company, stage 1). The frozen date and its role are the Khoá sổ tab; the chart the company was built on is the
 * Sơ đồ tài khoản tab.
 */
export default function AccountingCompanyPage(): ReactElement {
  const { t } = useTranslation();
  const form = useAccountingForm('accounting/company', (draft) => {
    const json: Record<string, unknown> = {};
    for (const [name, next] of Object.entries(draft)) {
      if (name === 'creditLimit')
        json[name] = next === '' || next === null ? null : Number(next);
      else json[name] = next === '' ? null : next;
    }
    return json;
  });
  const { current, canUpdate, value, set, error } = form;
  const suggestions = useSettingsData<{ data: Record<string, Suggestion> }>(
    'accounting/company/suggestions',
  );
  const label = (name: string) => t(`accounting.company.fields.${name}`);

  const account = (
    name: string,
    kind: 'account' | 'costCenter' = 'account',
  ) => {
    const chosen = (value(name) as string | null) || null;
    const hint = suggestions.data?.data?.[name];
    return (
      <Field
        key={name}
        id={`company-${name}`}
        label={label(name)}
        error={error(name)}
      >
        <AccountPicker
          id={`company-${name}`}
          kind={kind}
          label={label(name)}
          value={chosen}
          disabled={!canUpdate}
          invalid={error(name) !== undefined}
          {...(FILTERS[name] ? { filter: FILTERS[name] } : {})}
          onChange={(next) => set(name, next)}
        />
        {!chosen && hint && canUpdate && kind === 'account' ? (
          <p className='flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground'>
            <span>
              {t('accounting.company.suggest', {
                account: `${hint.number} ${hint.name}`,
              })}
            </span>
            <Button
              type='button'
              variant='link'
              size='sm'
              className='h-auto px-0'
              onClick={() => set(name, hint.id)}
            >
              {t('accounting.company.suggestUse')}
            </Button>
          </p>
        ) : null}
      </Field>
    );
  };

  const separate = value('bookAdvancePaymentsInSeparatePartyAccount') === true;

  return (
    <SettingsModulePage
      title={t('accounting.company.title')}
      description={t('accounting.company.description')}
    >
      <FormFrame form={form}>
        {current ? (
          <>
            <Section title={t('accounting.company.sections.general')}>
              <Field
                id='company-companyName'
                label={label('companyName')}
                error={error('companyName')}
              >
                <TextInput
                  id='company-companyName'
                  value={asText(value('companyName'))}
                  disabled={!canUpdate}
                  onChange={(next) => set('companyName', next)}
                />
              </Field>
              <Field
                id='company-taxId'
                label={label('taxId')}
                error={error('taxId')}
              >
                <TextInput
                  id='company-taxId'
                  value={asText(value('taxId'))}
                  disabled={!canUpdate}
                  onChange={(next) => set('taxId', next)}
                />
              </Field>
              <Field
                id='company-defaultCurrency'
                label={label('defaultCurrency')}
                hint={t('accounting.company.currencyHint')}
              >
                <TextInput
                  id='company-defaultCurrency'
                  value={asText(current.defaultCurrency)}
                  disabled
                  onChange={() => undefined}
                />
              </Field>
              {account('costCenter', 'costCenter')}
            </Section>
            <Section title={t('accounting.company.sections.credit')}>
              {account('defaultReceivableAccount')}
              {account('defaultPayableAccount')}
              <Field
                id='company-creditLimit'
                label={label('creditLimit')}
                error={error('creditLimit')}
                hint={t('accounting.company.creditLimitHint')}
              >
                <MoneyField
                  id='company-creditLimit'
                  label={label('creditLimit')}
                  value={asText(value('creditLimit'))}
                  disabled={!canUpdate}
                  onChange={(next) => set('creditLimit', next)}
                />
              </Field>
              <Field
                id='company-paymentTerms'
                label={label('paymentTerms')}
                error={error('paymentTerms')}
              >
                <AccountPicker
                  id='company-paymentTerms'
                  kind='paymentTermsTemplate'
                  label={label('paymentTerms')}
                  value={(value('paymentTerms') as string | null) || null}
                  disabled={!canUpdate}
                  invalid={error('paymentTerms') !== undefined}
                  onChange={(next) => set('paymentTerms', next)}
                />
              </Field>
            </Section>
            <Section title={t('accounting.company.sections.income')}>
              {account('defaultIncomeAccount')}
              {account('defaultExpenseAccount')}
              {account('defaultDiscountAccount')}
              {account('writeOffAccount')}
              {account('bankChargesAccount')}
            </Section>
            <Section title={t('accounting.company.sections.rounding')}>
              {account('roundOffAccount')}
              {account('roundOffCostCenter', 'costCenter')}
              {account('roundOffForOpening')}
            </Section>
            <Section title={t('accounting.company.sections.money')}>
              {account('defaultCashAccount')}
              {account('defaultBankAccount')}
            </Section>
            <Section title={t('accounting.company.sections.advance')}>
              <div className='lg:col-span-2'>
                <SwitchRow
                  id='company-bookAdvance'
                  label={label('bookAdvancePaymentsInSeparatePartyAccount')}
                  hint={t('accounting.company.bookAdvanceHint')}
                  checked={separate}
                  disabled={!canUpdate}
                  onChange={(next) =>
                    set('bookAdvancePaymentsInSeparatePartyAccount', next)
                  }
                />
              </div>
              {/* Off: the three fields are hidden but keep their values (depends_on of company.json). */}
              {separate ? (
                <>
                  {account('defaultAdvanceReceivedAccount')}
                  {account('defaultAdvancePaidAccount')}
                  <div className='lg:col-span-2'>
                    <SwitchRow
                      id='company-reconcileOnAdvance'
                      label={label('reconcileOnAdvancePaymentDate')}
                      hint={t('accounting.company.reconcileOnAdvanceHint')}
                      checked={value('reconcileOnAdvancePaymentDate') === true}
                      disabled={!canUpdate}
                      onChange={(next) =>
                        set('reconcileOnAdvancePaymentDate', next)
                      }
                    />
                  </div>
                </>
              ) : null}
              <Field
                id='company-reconciliation'
                label={label('reconciliationTakesEffectOn')}
                error={error('reconciliationTakesEffectOn')}
              >
                <ChoiceField
                  id='company-reconciliation'
                  label={label('reconciliationTakesEffectOn')}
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
          </>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}
