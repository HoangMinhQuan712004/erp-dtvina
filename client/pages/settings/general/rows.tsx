import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { CatalogPicker } from '#components/catalog-picker';
import { PickedValue } from '#components/picked-value';
import { SegmentedButtons } from '#components/segmented-buttons';
import { SELECT_UP_TO } from '#lib/choice-limit';
import { useFeatureOff } from '#lib/features';
import { Input } from '#components/ui/input';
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
import { useRoleNames, useTitle } from '../permissions/data.js';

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
  const { t, i18n } = useTranslation();
  const group = SETTING_GROUPS.find((item) => item.key === key)!;
  const { current, canUpdate, value, set, error } = form;
  const savedBefore = (name: string): string => asText(current?.[name]);
  const roles = useRoleNames().data?.data;
  const roleTitle = useTitle();
  const roleText = (raw: string): string => {
    if (!raw) return t('generalSettings.unset');
    const found = roles?.find((role) => role.key === raw);
    return found ? roleTitle(found.title, found.key) : raw;
  };

  const label = (row: SettingRowDefinition): string =>
    t(`generalSettings.${key}.${row.name}.label`);
  // Only a setting easily read wrong has a line under its label (vong-3-day-dan.md, 16).
  const booksOff = useFeatureOff('accounting');
  const hint = (row: SettingRowDefinition): string | undefined => {
    if (row.plain) return undefined;
    const base = `generalSettings.${key}.${row.name}`;
    // Thiết lập Sản xuất (mock `thiet-lap`): the example follows the number typed ("5 % cho nhập tới 21.000"), and the line about the
    // warehouse that posts nothing is there only while the books are on.
    const percent = Number(value(row.name)) || 0;
    const limit = Math.round(20000 * (1 + percent / 100));
    return t(
      key === 'manufacturing' &&
        row.name === 'defaultWipWarehouseId' &&
        !booksOff
        ? `${base}.hintBooks`
        : `${base}.hint`,
      { percent, limit: limit.toLocaleString(i18n.language) },
    );
  };
  const hinted = (row: SettingRowDefinition): { hint?: string } => {
    const text = hint(row);
    return text ? { hint: text } : {};
  };
  /** A row that belongs to the one above stands further in (the mock's `.row.sub`). */
  const subClass = (row: SettingRowDefinition): { className?: string } =>
    row.sub ? { className: 'pl-8 @[640px]/settings:pl-10' } : {};
  const optionLabel = (row: SettingRowDefinition, option: string): string =>
    t(`generalSettings.${key}.${row.name}.options.${option}.label`);

  /** Two or three short choices side by side. */
  const segmented = (
    row: SettingRowDefinition,
    choices: readonly string[],
    chosen: string,
    was: string,
    onChange: (next: string) => void,
    changed: boolean,
  ): ReactElement => {
    const options = choices.map((option) => ({
      value: option,
      label: optionLabel(row, option),
    }));
    const textOf = (option: string) =>
      options.find((item) => item.value === option)?.label ?? option;
    return (
      <SettingRow
        key={row.name}
        id={row.name}
        label={label(row)}
        {...hinted(row)}
        changed={changed}
        previous={textOf(was)}
        error={error(row.name)}
        {...subClass(row)}
        control={
          canUpdate ? (
            <SegmentedButtons
              value={chosen}
              options={options}
              ariaLabel={label(row)}
              onChange={onChange}
              className='justify-self-start'
            />
          ) : (
            <ReadOnlyValue>{textOf(chosen)}</ReadOnlyValue>
          )
        }
      />
    );
  };
  const priceCheck = (values: (name: string) => unknown): string =>
    values('maintainSameRate') !== true
      ? 'off'
      : values('maintainSameRateAction') === 'warn'
        ? 'warn'
        : 'block';

  const rowFor = (row: SettingRowDefinition): ReactElement => {
    const name = row.name;
    const id = `general-${key}-${name}`;
    if (row.kind === 'priceCheck')
      return segmented(
        row,
        ['off', 'warn', 'block'],
        priceCheck(value),
        priceCheck((field) => current?.[field]),
        (next) => {
          set('maintainSameRate', next !== 'off');
          if (next !== 'off') set('maintainSameRateAction', next);
        },
        form.changed('maintainSameRate') ||
          form.changed('maintainSameRateAction'),
      );
    if (row.kind === 'segmented' && row.options)
      return segmented(
        row,
        row.options,
        asText(value(name)) || row.options[0],
        savedBefore(name) || row.options[0],
        (next) => set(name, next),
        form.changed(name),
      );
    if (row.kind === 'percent')
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={id}
          label={label(row)}
          {...hinted(row)}
          changed={form.changed(name)}
          previous={`${savedBefore(name)}%`}
          error={error(name)}
          control={
            canUpdate ? (
              <span className='flex items-center gap-2'>
                <Input
                  id={id}
                  type='number'
                  min={0}
                  max={100}
                  inputMode='decimal'
                  value={asText(value(name))}
                  onChange={(event) =>
                    set(
                      name,
                      event.target.value === ''
                        ? ''
                        : Number(event.target.value),
                    )
                  }
                  aria-invalid={error(name) !== undefined}
                  className='w-28 text-right tabular-nums pointer-coarse:min-h-11'
                />
                <span className='text-muted-foreground'>%</span>
              </span>
            ) : (
              <ReadOnlyValue>{`${asText(value(name))}%`}</ReadOnlyValue>
            )
          }
        />
      );
    if (row.kind === 'role') {
      const chosenRole = asText(value(name));
      const items = [
        { value: NONE, label: t('generalSettings.unset') },
        ...(roles ?? []).map((role) => ({
          value: role.key,
          label: roleTitle(role.title, role.key),
        })),
      ];
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={id}
          label={label(row)}
          {...hinted(row)}
          changed={form.changed(name)}
          previous={roleText(savedBefore(name))}
          error={error(name)}
          {...subClass(row)}
          control={
            canUpdate ? (
              <ChoiceCombobox
                id={id}
                label={label(row)}
                value={chosenRole || NONE}
                options={items}
                onChange={(next) => {
                  if (next) set(name, next === NONE ? null : next);
                }}
              />
            ) : (
              <ReadOnlyValue>{roleText(chosenRole)}</ReadOnlyValue>
            )
          }
        />
      );
    }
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
            ) : items.length > SELECT_UP_TO ? (
              <ChoiceCombobox
                id={id}
                label={label(row)}
                value={shown}
                options={items}
                onChange={(next) => {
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
                className='w-full pointer-coarse:min-h-11'
              />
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
