import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, type ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import {
  ChoiceSettingRow,
  ReadOnlyValue,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
  SwitchSettingRow,
} from '#components/settings-form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { forgetErpSettings } from '#hooks/use-erp-settings';
import { forgetCurrencies } from '#hooks/use-currencies';

import { companyBody } from '../accounting/company-body.js';
import { useCompanyRows } from '../accounting/company-rows.js';
import { FormFrame } from '../accounting/form-frame.js';
import { asText, useAccountingForm } from '../accounting/use-form.js';
import { SettingsModulePage } from '../settings-module-page.js';
import {
  SETTING_GROUPS,
  type SettingGroupKey,
  type SettingRowDefinition,
} from './groups.js';

const NONE = '__none__';
const LIST_CLASS =
  'w-auto min-w-(--anchor-width) max-w-[min(24rem,var(--available-width))]';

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
  const readsAccounting = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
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
  const { current, canUpdate, value, set, error } = form;
  // What other screens read of these settings (the digits of an amount, the group a new customer starts in) is read again after
  // the tab is left, so a saved change is there on the next form.
  useEffect(
    () => () => {
      forgetErpSettings();
      forgetCurrencies();
    },
    [],
  );
  const savedBefore = (name: string): string => asText(current?.[name]);

  const label = (row: SettingRowDefinition): string =>
    t(`generalSettings.${key}.${row.name}.label`);
  const hint = (row: SettingRowDefinition): string =>
    t(`generalSettings.${key}.${row.name}.hint`);
  const optionLabel = (row: SettingRowDefinition, option: string): string =>
    t(`generalSettings.${key}.${row.name}.options.${option}.label`);

  const rowFor = (row: SettingRowDefinition): ReactElement => {
    const name = row.name;
    const id = `general-${key}-${name}`;
    if (row.kind === 'switch')
      return (
        <SwitchSettingRow
          key={name}
          id={name}
          controlId={id}
          label={label(row)}
          hint={hint(row)}
          checked={value(name) === true}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={t(
            current?.[name] === true
              ? 'generalSettings.on'
              : 'generalSettings.off',
          )}
          error={error(name)}
          onChange={(next) => set(name, next)}
        />
      );
    if (row.kind === 'choice' && row.options && row.options.length <= 3)
      return (
        <ChoiceSettingRow<string>
          key={name}
          id={name}
          controlId={id}
          label={label(row)}
          hint={hint(row)}
          value={asText(value(name)) || row.options[0]}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={optionLabel(row, savedBefore(name) || row.options[0])}
          error={error(name)}
          choices={row.options.map((option) => ({
            value: option,
            label: optionLabel(row, option),
            description: t(
              `generalSettings.${key}.${name}.options.${option}.description`,
            ),
          }))}
          onChange={(next) => set(name, next)}
        />
      );
    if (row.kind === 'choice' || row.kind === 'digits') {
      const empty = row.kind === 'digits';
      const items = [
        ...(empty
          ? [{ value: NONE, label: t('generalSettings.digitsEmpty') }]
          : []),
        ...(row.kind === 'digits'
          ? Array.from({ length: 10 - (row.from ?? 0) }, (_, index) => {
              const digits = String((row.from ?? 0) + index);
              return { value: digits, label: digits };
            })
          : (row.options ?? []).map((option) => ({
              value: option,
              label: optionLabel(row, option),
            }))),
      ];
      const current_ = asText(value(name));
      const shown = current_ === '' && empty ? NONE : current_;
      const textOfSaved = (): string => {
        const saved = savedBefore(name);
        return (
          items.find((item) => item.value === (saved === '' ? NONE : saved))
            ?.label ?? saved
        );
      };
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={id}
          label={label(row)}
          hint={hint(row)}
          changed={form.changed(name)}
          previous={textOfSaved()}
          error={error(name)}
          control={
            !canUpdate ? (
              <ReadOnlyValue empty={t('generalSettings.unset')}>
                {items.find((item) => item.value === shown)?.label}
              </ReadOnlyValue>
            ) : (
              <Select
                value={shown || null}
                items={items}
                onValueChange={(next) => {
                  if (!next) return;
                  set(
                    name,
                    next === NONE
                      ? null
                      : row.kind === 'digits'
                        ? Number(next)
                        : String(next),
                  );
                }}
              >
                <SelectTrigger
                  id={id}
                  aria-label={label(row)}
                  className='w-full pointer-coarse:min-h-11'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  alignItemWithTrigger={false}
                  className={LIST_CLASS}
                >
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )
          }
        />
      );
    }
    // A link to a catalog: the picker of the field that names it.
    const chosen = (value(name) as string | null) || null;
    return (
      <SettingRow
        key={name}
        id={name}
        controlId={id}
        label={label(row)}
        hint={hint(row)}
        changed={form.changed(name)}
        error={error(name)}
        control={
          <CatalogPicker
            id={id}
            label={label(row)}
            noun={t(`generalSettings.${key}.${name}.noun`)}
            source={row.source!}
            invalid={error(name) !== undefined}
            value={chosen}
            icon={group.icon}
            tone={group.tone}
            clearable
            disabled={!canUpdate}
            onChange={(next) => set(name, next)}
          />
        }
      />
    );
  };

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
              {group.rows.map((row) => rowFor(row))}
              {terms && readsAccounting ? companyRowFor(terms) : null}
            </SettingsGroup>
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}
