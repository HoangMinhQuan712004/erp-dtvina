import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { PickedValue } from '#components/picked-value';
import {
  ChoiceSettingRow,
  ReadOnlyValue,
  SettingRow,
  SwitchSettingRow,
} from '#components/settings-form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { asText, type useAccountingForm } from '../accounting/use-form.js';
import {
  SETTING_GROUPS,
  type SettingGroupKey,
  type SettingRowDefinition,
} from './groups.js';

const NONE = '__none__';
const LIST_CLASS =
  'w-auto min-w-(--anchor-width) max-w-[min(24rem,var(--available-width))]';

/**
 * The rows of one group of `groups.ts` over a settings form: the group's own page draws them, and the company's page
 * draws the number settings as its "Cách hiện số" group (docs/design/cai-dat-gon.md, "Công ty").
 */
export function useGeneralRows(
  form: ReturnType<typeof useAccountingForm>,
  key: SettingGroupKey,
): (row: SettingRowDefinition) => ReactElement {
  const { t } = useTranslation();
  const group = SETTING_GROUPS.find((item) => item.key === key)!;
  const { current, canUpdate, value, set, error } = form;
  const savedBefore = (name: string): string => asText(current?.[name]);

  const label = (row: SettingRowDefinition): string =>
    t(`generalSettings.${key}.${row.name}.label`);
  // Only a setting easily read wrong has a line under its label (vong-3-day-dan.md, 16).
  const hint = (row: SettingRowDefinition): string | undefined =>
    row.plain ? undefined : t(`generalSettings.${key}.${row.name}.hint`);
  const hinted = (row: SettingRowDefinition): { hint?: string } => {
    const text = hint(row);
    return text ? { hint: text } : {};
  };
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
          {...hinted(row)}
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
          {...hinted(row)}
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
          {...hinted(row)}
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
        {...hinted(row)}
        changed={form.changed(name)}
        error={error(name)}
        control={
          canUpdate ? (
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
              onChange={(next) => set(name, next)}
            />
          ) : (
            <PickedValue
              source={row.source!}
              value={chosen ?? ''}
              empty={t('generalSettings.unset')}
            />
          )
        }
      />
    );
  };

  return rowFor;
}
