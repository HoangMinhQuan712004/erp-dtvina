import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2 } from 'lucide-react';
import { useEffect, type ReactElement } from 'react';

import { SettingsGroup, SettingsLayout } from '#components/settings-form';
import { forgetCurrencies } from '#hooks/use-currencies';
import { forgetErpSettings } from '#hooks/use-erp-settings';

import { SETTING_GROUPS } from '../general/groups.js';
import { useGeneralRows } from '../general/rows.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { companyBody } from './company-body.js';
import { useCompanyRows } from './company-rows.js';
import { COMPANY_GROUPS } from './fields.js';
import { FormFrame } from './form-frame.js';
import { useAccountingForm } from './use-form.js';

const FIELDS = COMPANY_GROUPS.flatMap((group) => group.rows);
const NUMBERS = SETTING_GROUPS.find((group) => group.key === 'system')!;
const NUMBER_FIELDS = NUMBERS.rows.map((row) => row.name);

/**
 * System settings → Công ty (docs/design/cai-dat-gon.md, "Công ty"): who the company is, how to reach it, what its
 * prints carry, and how it shows numbers. A page of its own, not a tab of the accounting settings. It is short, so it
 * has no index of groups. "Cách hiện số" is the number settings, read and saved at `settings/system`; the page keeps
 * one save bar, one Hoàn tác and one leave question over both.
 */
export default function AccountingCompanyPage(): ReactElement {
  const { t } = useTranslation();
  const readsNumbers = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'read',
  }).can;
  const title = t('settingsHome.company');
  const form = useAccountingForm('accounting/company', companyBody, {
    tab: title,
    groupOf: (field) => {
      if (NUMBER_FIELDS.includes(field))
        return t('ownPages.company.numbers.title');
      const group = COMPANY_GROUPS.find((item) => item.rows.includes(field));
      return group
        ? t(`accounting.company.groups.${group.id}.title`)
        : undefined;
    },
    also: {
      path: 'settings/system',
      fields: NUMBER_FIELDS,
      body: (draft) => draft,
      active: readsNumbers,
    },
  });
  const rowFor = useCompanyRows(form, { fields: FIELDS });
  const numberRow = useGeneralRows(form, 'system');
  // What other screens read of the number settings is read again after the page is left.
  useEffect(
    () => () => {
      forgetErpSettings();
      forgetCurrencies();
    },
    [],
  );

  return (
    <SettingsModulePage
      layout='form'
      ownPage
      title={title}
      icon={Building2}
      tone='green'
      description={t('ownPages.company.description')}
    >
      <FormFrame form={form}>
        {form.current ? (
          <SettingsLayout>
            {COMPANY_GROUPS.map((group) => (
              <SettingsGroup
                key={group.id}
                id={`company-group-${group.id}`}
                tone={group.tone}
                icon={group.icon}
                title={t(`accounting.company.groups.${group.id}.title`)}
                description={t(
                  `accounting.company.groups.${group.id}.description`,
                )}
              >
                {group.rows.map(rowFor)}
              </SettingsGroup>
            ))}
            {readsNumbers ? (
              <SettingsGroup
                id='company-group-numbers'
                tone={NUMBERS.tone}
                icon={NUMBERS.icon}
                title={t('ownPages.company.numbers.title')}
                description={t('ownPages.company.numbers.description')}
              >
                {NUMBERS.rows.map((row) => numberRow(row))}
              </SettingsGroup>
            ) : null}
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}
