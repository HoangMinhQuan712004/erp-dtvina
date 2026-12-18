import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import type { CatalogRefs } from '#components/document-list';
import { Switch } from '#components/ui/switch';

import {
  readText,
  type FieldKit,
} from '../../accounting/invoices/doc-fields.js';
import { OptionalRow } from '../optional-row.js';

const MONEY = new Set(['discountAmount', 'writeOffAmount']);
const PERCENT = new Set(['additionalDiscountPercentage']);

export interface OptionalFieldProps {
  readonly kit: FieldKit;
  readonly name: string;
  readonly refs?: CatalogRefs;
  readonly problems: Readonly<Record<string, string>>;
  /** The row's name when it is not the field's title. */
  readonly label?: string;
}

/**
 * One of the fields few purchase invoices fill, as a row of "Khác" (mock, `sua-mh2d-1.md` A): nothing when the field
 * does not apply, the dashed box until it has a value.
 */
export function OptionalField({
  kit,
  name,
  refs,
  problems,
  label,
}: OptionalFieldProps): ReactElement | null {
  const { t, i18n } = useTranslation();
  const field = kit.field(name);
  if (!field || !kit.shown(name)) return null;
  const value = kit.values[name] ?? '';
  const title = label ?? t(field.title);
  const toggle = field.type === 'boolean';
  const unnamed =
    field.type === 'catalog' &&
    Boolean(value) &&
    !refs?.[field.catalog ?? '']?.[value];
  // A zero discount or write-off is one not filled.
  const empty = (MONEY.has(name) || PERCENT.has(name)) && !Number(value);
  const text =
    unnamed || empty
      ? ''
      : readText(
          field,
          value,
          MONEY.has(name) ? 'money' : PERCENT.has(name) ? 'percent' : undefined,
          i18n.language,
          t,
          refs,
        );
  let control: ReactNode = kit.headControl(name, undefined, title);
  if (toggle)
    control = (
      <div className='flex min-h-8 items-center justify-end pointer-coarse:min-h-11'>
        <Switch
          aria-label={title}
          checked={value === 'true'}
          onCheckedChange={(next) => kit.set(name, next ? 'true' : 'false')}
        />
      </div>
    );
  const typed = ['text', 'longText', 'number', 'money'].includes(field.type);
  return (
    <OptionalRow
      name={name}
      label={title}
      hint={t(
        `purchasingScreens.invoice.side.${typed || MONEY.has(name) || PERCENT.has(name) ? 'type' : 'pick'}`,
      )}
      value={text}
      error={problems[name]}
      control={control}
      // A value whose name the form does not hold shows in its own control, never as a code.
      opened={unnamed}
    />
  );
}
