import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ChoiceField } from './inputs.js';
import { useSources } from './source-hooks.js';

/**
 * The "Document Type" of an accounting dimension and the "Accounting Dimension" of a filter: a choice among the catalogs the
 * server lets a dimension be made of (`accounting/dimensions/sources`). The server holds the list, so a catalog added later
 * shows here with no change. A value that is not (or no longer) in the list stays a choice, so a saved record still reads.
 */
export function SourceField({
  mode,
  id,
  label,
  value,
  onChange,
  invalid,
  describedBy,
  disabled,
  clearable,
}: {
  readonly mode: 'dimension' | 'filter';
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** `title` is the chosen catalog's translation key (the form names a new dimension after it). */
  readonly onChange: (value: string, title?: string) => void;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  readonly clearable?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const sources = useSources(mode);
  const list = [...(sources ?? [])];
  if (value && !list.some((item) => item.type === value))
    list.push({ type: value, title: `catalogs.types.${value}` });
  return (
    <ChoiceField
      id={id}
      label={label}
      value={value}
      options={list.map((item) => ({
        value: item.type,
        label: t(item.title),
      }))}
      invalid={invalid}
      describedBy={describedBy}
      disabled={disabled}
      clearable={clearable}
      onChange={(next) =>
        onChange(
          next,
          list.find((item) => item.type === next)?.title,
        )
      }
    />
  );
}

/** A source's name, for reading a saved record. */
export function SourceText({
  mode,
  value,
}: {
  readonly mode: 'dimension' | 'filter';
  readonly value: string;
}): ReactElement {
  const { t } = useTranslation();
  const sources = useSources(mode);
  const found = sources?.find((item) => item.type === value);
  return <span>{t(found?.title ?? `catalogs.types.${value}`)}</span>;
}
