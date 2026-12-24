/* eslint-disable react-refresh/only-export-components -- the sample function and the row names are read by the page and the tests beside the row component */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { ReadOnlyValue, SettingRow } from '#components/settings-form';
import { TouchSwitch } from '#components/touch-switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { SELECT_UP_TO } from '#lib/choice-limit';
import { NUMBER_FORMAT_OPTIONS } from '../general/groups.js';
import { asText, type useAccountingForm } from './use-form.js';

type Form = ReturnType<typeof useAccountingForm>;

const NONE = '__none__';
const LIST_CLASS =
  'w-auto min-w-(--anchor-width) max-w-[min(24rem,var(--available-width))]';
const SAMPLE = 1234567.891;

/** The sample amount as the chosen number format shows it, so each choice reads as an example and not as a pattern. */
export function sampleNumber(format: string): string {
  const grouped = (value: string, separator: string): string =>
    value.replace(/\B(?=(\d{3})+(?!\d))/gu, separator);
  const [whole, fraction] = SAMPLE.toFixed(3).split('.') as [string, string];
  const two = fraction.slice(0, 2);
  const rounded = String(Math.round(SAMPLE));
  switch (format) {
    case 'dotComma2':
      return `${grouped(whole, '.')},${two}`;
    case 'spaceDot2':
      return `${grouped(whole, ' ')}.${two}`;
    case 'spaceComma2':
      return `${grouped(whole, ' ')},${two}`;
    case 'apostropheDot2':
      return `${grouped(whole, '’')}.${two}`;
    case 'commaSpaceDot2':
      return `${grouped(whole, ', ')}.${two}`;
    case 'indian': {
      const last = whole.slice(-3);
      const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/gu, ',');
      return `${rest ? `${rest},` : ''}${last}.${two}`;
    }
    case 'commaDot3':
      return `${grouped(whole, ',')}.${fraction}`;
    case 'dot0':
      return grouped(rounded, '.');
    case 'comma0':
      return grouped(rounded, ',');
    default:
      return `${grouped(whole, ',')}.${two}`;
  }
}

/** The five number settings of the Công ty page, in the order of the drawing: three boxes, then rounding and the switch. */
export const NUMBER_ROWS = [
  'numberFormat',
  'currencyPrecision',
  'floatPrecision',
  'roundingMethod',
  'useNumberFormatFromCurrency',
] as const;
export type NumberRow = (typeof NUMBER_ROWS)[number];

/**
 * One of the number settings as the drawing has it (cai-dat-5-man-v2/01-cong-ty-1440.png): the label over a 32px box, the
 * format choices written as an example ("1.234.567,89"), the rounding as a choice box, the currency switch as Tắt / Bật.
 * The long explanation each setting has is the label's tooltip, not text under the box. Read and saved by the page's
 * form at `settings/system`.
 */
export function NumberRowField({
  name,
  form,
}: {
  readonly name: NumberRow;
  readonly form: Form;
}): ReactElement {
  const { t } = useTranslation();
  const label = t(`companyPage.numbers.${name}`);
  const explanation = t(`generalSettings.system.${name}.hint`);
  const labelNode = (
    <span title={explanation} className='cursor-help'>
      {label}
    </span>
  );
  const id = `company-${name}`;
  const { canUpdate } = form;
  if (name === 'useNumberFormatFromCurrency') {
    const on = form.value(name) === true;
    return (
      <SettingRow
        id={name}
        controlId={id}
        label={labelNode}
        changed={form.changed(name)}
        error={form.error(name)}
        control={
          <TouchSwitch
            id={id}
            checked={on}
            ariaLabel={label}
            disabled={!canUpdate}
            onCheckedChange={(next) => form.set(name, next)}
            className='justify-start'
            label={
              <span className='text-13 text-muted-foreground'>
                {t(on ? 'companyPage.numbers.on' : 'companyPage.numbers.off')}
              </span>
            }
          />
        }
      />
    );
  }
  const digits = name === 'currencyPrecision' || name === 'floatPrecision';
  const from = name === 'floatPrecision' ? 2 : 0;
  const items = digits
    ? [
        // An empty digit count follows the number format.
        { value: NONE, label: t('companyPage.numbers.follow') },
        ...Array.from({ length: 10 - from }, (_, index) => {
          const value = String(from + index);
          return { value, label: value };
        }),
      ]
    : name === 'numberFormat'
      ? NUMBER_FORMAT_OPTIONS.map((option) => ({
          value: option,
          label: sampleNumber(option),
        }))
      : ['bankers', 'commercial'].map((option) => ({
          value: option,
          label: t(
            `generalSettings.system.roundingMethod.options.${option}.label`,
          ),
        }));
  const raw = asText(form.value(name));
  const shown =
    raw === '' && digits
      ? NONE
      : raw || (name === 'numberFormat' ? 'commaDot2' : '');
  const saved = asText(form.current?.[name]);
  const textOf = (value: string): string =>
    items.find((item) => item.value === (value === '' ? NONE : value))?.label ??
    value;
  return (
    <SettingRow
      id={name}
      controlId={id}
      label={labelNode}
      changed={form.changed(name)}
      previous={textOf(saved)}
      error={form.error(name)}
      control={
        canUpdate ? (
          items.length > SELECT_UP_TO ? (
            <ChoiceCombobox
              id={id}
              label={label}
              value={shown}
              options={items}
              onChange={(next) => {
                if (!next) return;
                form.set(
                  name,
                  next === NONE ? null : digits ? Number(next) : String(next),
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
                form.set(
                  name,
                  next === NONE ? null : digits ? Number(next) : String(next),
                );
              }}
            >
              <SelectTrigger
                id={id}
                aria-label={label}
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
        ) : (
          <ReadOnlyValue empty={t('generalSettings.unset')}>
            {textOf(shown === NONE ? '' : shown)}
          </ReadOnlyValue>
        )
      }
    />
  );
}
