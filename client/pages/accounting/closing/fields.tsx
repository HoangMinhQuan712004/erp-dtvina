import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocGrid,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { DocControl } from '../payments/doc-control.js';
import { dayText } from './progress-model.js';
import { readValue } from '../payments/read-value.js';
import { CLOSING_FORM_FIELDS, CLOSING_KEY } from './config.js';

export interface ClosingBarProps {
  readonly onSave: () => void;
  readonly onSaveApprove?: () => void;
  readonly busy?: boolean;
  readonly edited: number;
  readonly onDiscard?: () => void;
  /** The page already binds Ctrl S (a record page does). */
  readonly pageSaves?: boolean;
}

/** The cells that take more than one part of the row: the account is a long name, the note is long text. */
const SPANS: Readonly<Record<string, 1 | 2 | 4>> = {
  closingAccountHead: 2,
  remarks: 4,
};

/**
 * The head of a period closing voucher (`period_closing_voucher.js`): the day it is made, the fiscal year, the first and last day
 * of the period (taken from the year when it is chosen, `get_period_start_end_date`), the account that takes the profit or the
 * loss, and the note copied to every closing line. A draft is typed in; an approved voucher reads the same cells.
 */
export function ClosingFields({
  description,
  draft,
  onChange,
  problems = {},
  refs,
  idPrefix,
  bar,
  top,
  after,
}: {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the voucher reads only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems?: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly bar?: ClosingBarProps;
  /** What stands above the cells (the voucher's progress). */
  readonly top?: ReactNode;
  /** What stands under them (the cancel note). */
  readonly after?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const editing = Boolean(onChange);
  const values = draft.values;
  const latestRef = useRef(draft);
  useEffect(() => {
    latestRef.current = draft;
  });
  const byName = new Map<string, DescribedField>(
    description.fields.map((field) => [field.name, field]),
  );

  /**
   * Choosing the year fills the two dates of the period (`get_period_start_end_date`): the day after the last approved voucher
   * of the year, else the first day of the year, to the last day of the year. The person may still change them.
   */
  function pickYear(fiscalYear: string): void {
    if (!onChange) return;
    onChange({ ...draft, values: { ...draft.values, fiscalYear } });
    if (!fiscalYear) return;
    void api
      .request<{ data: { periodStartDate: string; periodEndDate: string } }>({
        path: 'accounting/periodClosing/defaults',
        query: { fiscalYear },
      })
      .then(({ data }) => {
        const newest = latestRef.current;
        if (newest.values.fiscalYear !== fiscalYear) return;
        onChange({
          ...newest,
          values: {
            ...newest.values,
            periodStartDate: data.periodStartDate,
            periodEndDate: data.periodEndDate,
          },
        });
      })
      .catch(() => undefined);
  }

  const cell = (name: string): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const label = t(field.title);
    const error = problems[name];
    const id = fieldId(idPrefix, name);
    const span = SPANS[name] ?? 1;
    if (!editing) {
      // A day reads as dd/mm/yyyy, as in the form and in the catalogs (the shared `readValue` keeps the stored form).
      const text =
        field.type === 'date' && values[name]
          ? dayText(values[name])
          : readValue(field, values[name] ?? '', refs, t);
      return (
        <DocField key={name} name={name} label={label} span={span}>
          <p className='min-h-8 text-sm leading-8 break-words whitespace-pre-line'>
            {text || '—'}
          </p>
        </DocField>
      );
    }
    return (
      <DocField
        key={name}
        name={name}
        label={label}
        required={field.required}
        error={error}
        span={span}
        htmlFor={id}
      >
        <DocControl
          docType={CLOSING_KEY}
          field={field}
          id={id}
          label={label}
          value={values[name] ?? ''}
          onChange={(next) =>
            name === 'fiscalYear'
              ? pickYear(next)
              : onChange?.({
                  ...draft,
                  values: { ...draft.values, [name]: next },
                })
          }
          head={values}
          refs={refs}
          invalid={Boolean(error)}
          describedBy={error ? `${id}-error` : undefined}
          clearable={!field.required}
          className='w-full min-w-0'
        />
      </DocField>
    );
  };

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${byName.has(path) ? t(byName.get(path)!.title) : path}: ${message}`,
    }),
  );

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          {top}
          <DocGrid>{CLOSING_FORM_FIELDS.map(cell)}</DocGrid>
        </div>
      }
      after={after}
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accountingClosing.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accountingClosing.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}
