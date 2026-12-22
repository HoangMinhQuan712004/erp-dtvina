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
import {
  useCompanyItem,
  useFeatureOff,
  useHiddenSettings,
} from '#lib/features';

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
  // The default buying terms are Thiết lập mua hàng's own column of the company (server/features/company-access.ts).
  const readsBuying = useCan({
    resource: { type: 'settings', id: 'purchasing.settings' },
    action: 'read',
  }).can;
  const readsCompany = key === 'buying' ? readsBuying : readsAccounting;
  // Terms on paper are left out where the forms ask for the least.
  const noTerms = useFeatureOff('fullEntry');
  const terms = noTerms ? undefined : group.companyRow;
  const form = useAccountingForm(`settings/${key}`, (draft) => draft, {
    tab: t(`generalSettings.${key}.tab`),
    ...(terms
      ? {
          also: {
            path: 'accounting/company',
            fields: [terms],
            body: companyBody,
            active: readsCompany,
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
  const sections = (
    group.sections ?? [
      {
        key: 'all',
        icon: group.icon,
        tone: group.tone,
        rows: group.rows.map((row) => row.name),
      },
    ]
  ).filter((section) => section.rows.some((name) => !hidden.has(name)));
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
            {sections.map((section, index) => (
              <SettingsGroup
                key={section.key}
                id={`general-${key}-${section.key}`}
                tone={section.tone}
                icon={section.icon}
                title={t(
                  group.sections
                    ? `generalSettings.${key}.sections.${section.key}`
                    : `generalSettings.${key}.tab`,
                )}
                {...(group.sections
                  ? {}
                  : { description: t(`generalSettings.${key}.description`) })}
              >
                {section.rows.map((name) => {
                  const row = group.rows.find((item) => item.name === name);
                  return row && !hidden.has(name) ? rowFor(row) : null;
                })}
                {index === sections.length - 1 && terms && readsCompany
                  ? companyRowFor(terms)
                  : null}
              </SettingsGroup>
            ))}
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}
