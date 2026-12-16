import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, type ReactElement } from 'react';

import { SettingsGroup, SettingsLayout } from '#components/settings-form';
import { forgetErpSettings } from '#hooks/use-erp-settings';
import { forgetCurrencies } from '#hooks/use-currencies';

import { companyBody } from '../accounting/company-body.js';
import { useCompanyRows } from '../accounting/company-rows.js';
import { FormFrame } from '../accounting/form-frame.js';
import { useAccountingForm } from '../accounting/use-form.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SETTING_GROUPS, type SettingGroupKey } from './groups.js';
import { useGeneralRows } from './rows.js';
import { useHiddenSettings } from '#lib/features';
import { useCompanyItem } from '#lib/features';

/**
 * One of System Settings, Selling Settings, Buying Settings and Stock Settings (docs/design/catalogs.md, "Cài đặt"): the rows of its group
 * in `groups.ts`, read and saved through `GET`/`PUT /api/settings/:group`. The words are `generalSettings.<group>.<row>`; the save bar,
 * the "Đã sửa" marks, the leave question and the refusals under a row are the ones of the Accounts Settings tab. Selling and Buying
 * also show the company's default terms, which are saved on the company.
 */
export function GeneralSettingsPage({
  group: key,
}: {
  readonly group: SettingGroupKey;
}): ReactElement {
  const { t } = useTranslation();
  const group = SETTING_GROUPS.find((item) => item.key === key)!;
  const companyItem = useCompanyItem();
  const readsAccounting = useCan({
    resource: { type: 'settings', id: companyItem },
    action: 'read',
  }).can;
  const terms = group.companyRow;
  const form = useAccountingForm(`settings/${key}`, (draft) => draft, {
    tab: t(`generalSettings.${key}.tab`),
    ...(terms
      ? {
          also: {
            path: 'accounting/company',
            fields: [terms],
            body: companyBody,
            active: readsAccounting,
          },
        }
      : {}),
  });
  const companyRowFor = useCompanyRows(form, {
    fields: terms ? [terms] : [],
  });
  const rowFor = useGeneralRows(form, key);
  const hidden = useHiddenSettings(key);
  const { current } = form;
  // What other screens read of these settings (the digits of an amount, the group a new customer starts in) is read again after
  // the tab is left, so a saved change is there on the next form.
  useEffect(
    () => () => {
      forgetErpSettings();
      forgetCurrencies();
    },
    [],
  );
  return (
    <SettingsModulePage layout='form' title={t(`generalSettings.${key}.title`)}>
      <FormFrame form={form}>
        {current ? (
          <SettingsLayout>
            <SettingsGroup
              id={`general-${key}`}
              tone={group.tone}
              icon={group.icon}
              title={t(`generalSettings.${key}.tab`)}
              description={t(`generalSettings.${key}.description`)}
            >
              {group.rows
                .filter((row) => !hidden.has(row.name))
                .map((row) => rowFor(row))}
              {terms && readsAccounting ? companyRowFor(terms) : null}
            </SettingsGroup>
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}
