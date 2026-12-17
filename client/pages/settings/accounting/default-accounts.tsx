import { useTranslation } from '@nocobase/i18n/client';
import { useRef, type ReactElement } from 'react';
import { useLocation } from 'react-router';

import type { CatalogOption } from '#components/catalog-picker';
import {
  GroupIndex,
  SettingsGroup,
  SettingsLayout,
  type GroupIndexItem,
} from '#components/settings-form';

import { useFeatureOff } from '#lib/features';
import { companyBody } from './company-body.js';
import { useCompanyRows } from './company-rows.js';
import { DEFAULT_ACCOUNT_GROUPS, LINK_KINDS, openGroups } from './fields.js';
import { FormFrame } from './form-frame.js';
import { AccountingSettingsPage } from './frame.js';
import { optionText } from './link-value.js';
import { useAccountingForm } from './use-form.js';

const FIELDS = DEFAULT_ACCOUNT_GROUPS.flatMap((group) => group.rows);

/**
 * Kế toán → Thiết lập → Tài khoản mặc định (docs/design/thiet-lap-cong-ty.md, 2): every default account and cost centre
 * of the company. The values are the company's own, read and saved at `accounting/company`.
 */
export default function AccountingDefaultAccountsPage(): ReactElement {
  const { t } = useTranslation();
  const pickedRef = useRef<Record<string, CatalogOption | undefined>>({});
  const form = useAccountingForm('accounting/company', companyBody, {
    tab: t('accounting.defaultAccounts.tab'),
    groupOf: (field) => {
      const group = DEFAULT_ACCOUNT_GROUPS.find((item) =>
        item.rows.includes(field),
      );
      return group
        ? t(`accounting.company.groups.${group.id}.title`)
        : undefined;
    },
    consequence: (fields) => {
      const only = fields.length === 1 ? fields[0] : undefined;
      const option = only ? pickedRef.current[only] : undefined;
      return only && option && LINK_KINDS[only] === 'account'
        ? t('accounting.company.savedAccount', {
            account: optionText(option) ?? option.name,
          })
        : undefined;
    },
  });
  // Right after a chart load the Sơ đồ tab sends the names of the rows it filled in the route's state (`JustFilledState`).
  const routeState = useLocation().state as { justFilled?: unknown } | null;
  const rowFor = useCompanyRows(form, {
    fields: FIELDS,
    filled: Array.isArray(routeState?.justFilled)
      ? (routeState.justFilled as string[])
      : [],
    onPicked: (field, option) => {
      pickedRef.current[field] = option;
    },
  });
  const groups = openGroups(
    DEFAULT_ACCOUNT_GROUPS,
    useFeatureOff('foreignCurrency'),
  );
  const indexItems: GroupIndexItem[] = groups.map((group) => {
    const changed = group.rows.filter((row) => form.changed(row)).length;
    const errors = group.rows.filter(
      (row) => form.error(row) !== undefined,
    ).length;
    return {
      id: `default-accounts-group-${group.id}`,
      tone: group.tone,
      icon: group.icon,
      title: t(`accounting.company.groups.${group.id}.short`),
      ...(changed ? { changed } : {}),
      ...(errors ? { errors } : {}),
    };
  });

  return (
    <AccountingSettingsPage>
      <FormFrame form={form}>
        {form.current ? (
          <SettingsLayout
            index={
              <GroupIndex
                groups={indexItems}
                footer={t('accounting.defaultAccounts.footerIndex', {
                  count: groups.flatMap((group) => group.rows).length,
                })}
              />
            }
          >
            {groups.map((group) => (
              <SettingsGroup
                key={group.id}
                id={`default-accounts-group-${group.id}`}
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
