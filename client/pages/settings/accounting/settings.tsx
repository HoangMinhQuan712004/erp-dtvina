import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { SettingsModulePage } from '../settings-module-page.js';
import { ageingRangeIsValid } from './ageing.js';
import { Field, RoleField, Section, SwitchRow, TextInput } from './form.js';
import { FormFrame } from './form-frame.js';
import { asText, useAccountingForm } from './use-form.js';

/**
 * The checks of accounts_settings.json that stage 1 carries (docs/design/accounting-fields/khai-bao.md, Accounts Settings),
 * in the groups ERPNext's tabs make. `enableImmutableLedger` is the one field of stage 2 that is already built (B4's ledger
 * reads it), so it sits with the ledger group instead of being left without a place to set it.
 */
const GROUPS: readonly {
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
      'previewMode',
    ],
  },
  {
    title: 'taxes',
    checks: [
      'addTaxesFromItemTaxTemplate',
      'addTaxesFromTaxesAndChargesTemplate',
      'roundRowWiseTax',
      'bookTaxDiscountLoss',
    ],
  },
];
const LEDGER_CHECKS = [
  'showBalanceInCoa',
  'mergeSimilarAccountHeads',
  'ignoreIsOpeningCheckForReporting',
  'enableImmutableLedger',
] as const;

/** The two ways of adding taxes cannot both be on (accounts_settings.py `validate_stale_days`'s neighbour; 400 on the server). */
const EXCLUSIVE: Readonly<Record<string, string>> = {
  addTaxesFromItemTaxTemplate: 'addTaxesFromTaxesAndChargesTemplate',
  addTaxesFromTaxesAndChargesTemplate: 'addTaxesFromItemTaxTemplate',
};

/** System settings → Kế toán → Thiết lập (Accounts Settings, stage 1). */
export default function AccountingSettingsPage(): ReactElement {
  const { t } = useTranslation();
  const form = useAccountingForm('accounting/settings', (draft) => {
    const json: Record<string, unknown> = {};
    for (const [name, next] of Object.entries(draft)) {
      if (name.endsWith('RemarksLength')) json[name] = Number(next || 0);
      else json[name] = next === '' ? null : next;
    }
    return json;
  });
  const { current, canUpdate, value, set, error } = form;
  const label = (name: string) => t(`accounting.settings.fields.${name}`);
  const hint = (name: string) => t(`accounting.settings.hints.${name}`);
  const ageing = asText(value('defaultAgeingRange'));
  const ageingBad = ageing !== '' && !ageingRangeIsValid(ageing);

  const check = (name: string) => (
    <div key={name} className='flex flex-col gap-1.5 lg:col-span-2'>
      <SwitchRow
        id={`settings-${name}`}
        label={label(name)}
        hint={hint(name)}
        checked={value(name) === true}
        disabled={!canUpdate}
        onChange={(next) => {
          set(name, next);
          const other = EXCLUSIVE[name];
          if (next && other && value(other) === true) set(other, false);
        }}
      />
      {error(name) ? (
        <p className='text-sm text-destructive'>{error(name)}</p>
      ) : null}
    </div>
  );
  const number = (name: string) => (
    <Field
      key={name}
      id={`settings-${name}`}
      label={label(name)}
      hint={hint(name)}
      error={error(name)}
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
  const role = (name: string) => (
    <Field
      key={name}
      id={`settings-${name}`}
      label={label(name)}
      hint={hint(name)}
      error={error(name)}
    >
      <RoleField
        id={`settings-${name}`}
        label={label(name)}
        value={asText(value(name))}
        disabled={!canUpdate}
        onChange={(next) => set(name, next)}
      />
    </Field>
  );

  return (
    <SettingsModulePage
      title={t('accounting.settings.title')}
      description={t('accounting.settings.description')}
    >
      <FormFrame form={form} disabled={ageingBad}>
        {current ? (
          <>
            {GROUPS.map((group) => (
              <Section
                key={group.title}
                title={t(`accounting.settings.groups.${group.title}`)}
              >
                {group.checks.map(check)}
              </Section>
            ))}
            <Section title={t('accounting.settings.groups.credit')}>
              {role('creditController')}
              {check('enableOverdueBillingThreshold')}
              {value('enableOverdueBillingThreshold') === true
                ? role('roleAllowedToBypassOverdueBilling')
                : null}
            </Section>
            <Section title={t('accounting.settings.groups.reports')}>
              {LEDGER_CHECKS.map(check)}
              <Field
                id='settings-ageing'
                label={label('defaultAgeingRange')}
                hint={hint('defaultAgeingRange')}
                error={
                  error('defaultAgeingRange') ??
                  (ageingBad
                    ? t('accounting.settings.ageingInvalid')
                    : undefined)
                }
              >
                <TextInput
                  id='settings-ageing'
                  value={ageing}
                  disabled={!canUpdate}
                  onChange={(next) => set('defaultAgeingRange', next)}
                />
              </Field>
              {number('generalLedgerRemarksLength')}
              {number('receivablePayableRemarksLength')}
            </Section>
          </>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}
