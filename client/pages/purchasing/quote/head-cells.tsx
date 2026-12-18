/**
 * What the request for quotation and the quotation forms share with the purchase order's: the cells of the head, the
 * fields few fill ("Khác") and the errors at their rows.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocField,
  DOC_INVALID_CLASS,
  type DocError,
} from '#components/document-form';
import { dayText } from '#lib/day-text';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { textOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { OptionalRow } from '../optional-row.js';

export function useHeadCells({
  docType,
  description,
  draft,
  refs,
  idPrefix,
  problems,
  setValues,
}: {
  readonly docType: string;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly problems: Readonly<Record<string, string>>;
  readonly setValues: (patch: Record<string, string>) => void;
}) {
  const { t } = useTranslation();
  const values = draft.values;
  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const control = (
    name: string,
    options: {
      readonly required?: boolean;
      readonly onPick?: (next: string) => void;
    } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    const error = problems[name];
    return (
      <DocControl
        docType={docType}
        field={field}
        id={id}
        label={label(name)}
        value={values[name] ?? ''}
        onChange={options.onPick ?? ((next) => setValues({ [name]: next }))}
        head={values}
        refs={refs}
        invalid={Boolean(error)}
        describedBy={error ? `${id}-error` : undefined}
        clearable={!options.required}
        oneLine={field.type === 'text'}
        clamp={1}
        className='w-full min-w-0'
      />
    );
  };
  const cell = (
    name: string,
    options: {
      readonly required?: boolean;
      readonly onPick?: (next: string) => void;
    } = {},
  ): ReactElement | null =>
    byName.has(name) ? (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={options.required}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <div className='min-w-0 [&>*]:max-w-full'>{control(name, options)}</div>
      </DocField>
    ) : null;
  const dateCell = (
    name: string,
    options: {
      readonly required?: boolean;
      readonly onPick?: (next: string) => void;
    } = {},
  ): ReactElement | null =>
    byName.has(name) ? (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={options.required}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <DatePicker
          id={fieldId(idPrefix, name)}
          label={label(name)}
          value={values[name] ?? ''}
          onChange={options.onPick ?? ((next) => setValues({ [name]: next }))}
          clearable={!options.required}
          className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
        />
      </DocField>
    ) : null;
  /** A field few documents fill: the label and a dashed hint until pressed. */
  const optional = (
    name: string,
    hint: string,
    onPick?: (next: string) => void,
  ): ReactNode => {
    const field = byName.get(name);
    if (!field) return null;
    const value = values[name] ?? '';
    const named = field.catalog
      ? (
          refs as Record<string, Record<string, { name?: string }>> | undefined
        )?.[field.catalog]?.[value]?.name
      : undefined;
    return (
      <OptionalRow
        key={name}
        name={name}
        label={label(name)}
        hint={hint}
        value={
          !value
            ? ''
            : field.type === 'date'
              ? dayText(value)
              : textOf(named ?? value)
        }
        error={problems[name]}
        control={control(name, { onPick })}
      />
    );
  };
  return { byName, label, control, cell, dateCell, optional };
}

/** The server's refusals as the strip over the form lists them. */
export function formErrors(
  t: (key: string, values?: Record<string, unknown>) => string,
  problems: Readonly<Record<string, string>>,
  label: (name: string) => string,
  rows: Readonly<Record<string, readonly { readonly key: string }[]>>,
  openRow?: (key: string) => void,
): DocError[] {
  return Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.(\w+)\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = rows[line[1]]?.[Number(line[2])];
      return {
        field: row?.key ?? path,
        label: `${t('purchasingScreens.rowLabel', { number: Number(line[2]) + 1 })}: ${message}`,
        reveal: () => {
          if (row) openRow?.(row.key);
        },
      };
    }
    return { field: path, label: `${label(path)}: ${message}` };
  });
}
