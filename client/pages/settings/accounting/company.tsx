import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { SettingsGroup, SettingsLayout } from '#components/settings-form';

import { companyBody } from './company-body.js';
import { useCompanyRows } from './company-rows.js';
import { COMPANY_GROUPS } from './fields.js';
import { FormFrame } from './form-frame.js';
import { AccountingSettingsPage } from './frame.js';
import { useAccountingForm } from './use-form.js';

const FIELDS = COMPANY_GROUPS.flatMap((group) => group.rows);

/**
 * System settings → Công ty (docs/design/thiet-lap-cong-ty.md, 1): who the company is, how to reach it and what its
 * prints carry. About one screen, so it has no index of groups. The default accounts are the Tài khoản mặc định tab.
 */
export default function AccountingCompanyPage(): ReactElement {
  const { t } = useTranslation();
  const form = useAccountingForm('accounting/company', companyBody, {
    tab: t('accounting.company.tab'),
    groupOf: (field) => {
      const group = COMPANY_GROUPS.find((item) => item.rows.includes(field));
      return group
        ? t(`accounting.company.groups.${group.id}.title`)
        : undefined;
    },
  });
  const rowFor = useCompanyRows(form, { fields: FIELDS });

  return (
    <AccountingSettingsPage>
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
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </AccountingSettingsPage>
  );
}
