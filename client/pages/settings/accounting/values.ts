import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

import type { SettingSearchValue } from '#components/settings-form';

import { useSettingsData } from '../hooks.js';
import { LINK_KINDS } from './fields.js';
import { useOptionLookup } from './use-has-choices.js';

type Row = Record<string, unknown>;

/**
 * What each row holds now, for the settings search to show and to find by ("131" reaches "Tài khoản phải thu khách hàng").
 * The two tabs' data is read once here, without waiting: a row whose data has not come has no value yet.
 */
export function useAccountingSearchValues(): Readonly<
  Record<string, SettingSearchValue | undefined>
> {
  const { t } = useTranslation();
  const company = useSettingsData<{ data: Row }>('accounting/company').data
    ?.data;
  const settings = useSettingsData<{ data: Row }>('accounting/settings').data
    ?.data;
  const ids = (kind: string): string[] =>
    Object.entries(LINK_KINDS).flatMap(([name, k]) => {
      const id = company?.[name];
      return k === kind && typeof id === 'string' && id ? [id] : [];
    });
  const accounts = useOptionLookup('account', ids('account'));
  const centers = useOptionLookup('costCenter', ids('costCenter'));
  const templates = useOptionLookup(
    'paymentTermsTemplate',
    ids('paymentTermsTemplate'),
  );
  return useMemo(() => {
    const values: Record<string, SettingSearchValue> = {};
    const yesNo = (flag: unknown) =>
      flag === true ? t('settingsForm.yes') : t('settingsForm.no');
    if (company) {
      for (const [name, kind] of Object.entries(LINK_KINDS)) {
        const id = company[name];
        const found = (
          kind === 'account'
            ? accounts
            : kind === 'costCenter'
              ? centers
              : templates
        ).get(typeof id === 'string' ? id : '');
        values[name] = found
          ? {
              text: found.name,
              ...(found.number ? { number: found.number } : {}),
              rootType: found.rootType ?? null,
            }
          : { unset: !id };
      }
      for (const name of ['companyName', 'taxId'] as const) {
        const text = company[name];
        if (typeof text === 'string' && text) values[name] = { text };
      }
      values.defaultCurrency = {
        text:
          typeof company.defaultCurrency === 'string'
            ? company.defaultCurrency
            : '',
      };
      if (company.creditLimit !== null && company.creditLimit !== undefined)
        values.creditLimit = {
          text: Number(company.creditLimit).toLocaleString('vi-VN'),
        };
      values.bookAdvancePaymentsInSeparatePartyAccount = {
        text: yesNo(company.bookAdvancePaymentsInSeparatePartyAccount),
      };
      values.reconcileOnAdvancePaymentDate = {
        text: yesNo(company.reconcileOnAdvancePaymentDate),
      };
      const reconcile = company.reconciliationTakesEffectOn;
      if (typeof reconcile === 'string')
        values.reconciliationTakesEffectOn = {
          text: t(`accounting.company.reconciliation.${reconcile}`),
        };
      const frozen = company.accountsFrozenTillDate;
      if (typeof frozen === 'string' && frozen)
        values.accountsFrozenTillDate = { text: frozen };
      const role = company.roleAllowedForFrozenEntries;
      if (typeof role === 'string' && role)
        values.roleAllowedForFrozenEntries = { text: role };
    }
    if (settings) {
      for (const [name, value] of Object.entries(settings)) {
        if (typeof value === 'boolean') values[name] = { text: yesNo(value) };
        else if (
          (typeof value === 'string' || typeof value === 'number') &&
          value !== ''
        )
          values[name] = { text: String(value) };
      }
      values.taxSource = {
        text: t(
          settings.addTaxesFromItemTaxTemplate === true
            ? 'accounting.settings.taxSource.item.label'
            : settings.addTaxesFromTaxesAndChargesTemplate === true
              ? 'accounting.settings.taxSource.charges.label'
              : 'accounting.settings.taxSource.none.label',
        ),
      };
      if (typeof settings.roundingMethod === 'string')
        values.roundingMethod = {
          text: t(
            `accounting.settings.roundingMethod.${settings.roundingMethod}.label`,
          ),
        };
    }
    return values;
  }, [t, company, settings, accounts, centers, templates]);
}
