import { useTranslation } from '@nocobase/i18n/client';
import { PencilLineIcon } from 'lucide-react';
import { Fragment, useId, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { useReportFormat } from '#components/accounting-report/format';
import { ToneChip } from '#components/tone-chip';
import { MoneyInput } from '../../catalogs/money-input.js';

import {
  ADJUSTABLE_KEYS,
  ENTRY_KEYS,
  FORM_ROWS,
  entryProblem,
  type FormRow,
  type Section,
  type Source,
  type VatIndicator,
} from './model.js';

const SECTIONS: readonly Section[] = ['A', 'B', 'C', 'D', 'E'];

/** What the form needs from the screen: nothing but the figures and what to do with a tap. */
export interface FormTableProps {
  readonly byKey: ReadonlyMap<string, VatIndicator>;
  /** Locked: a return that is filed, or one the person may not change. */
  readonly readOnly: boolean;
  /** What is typed in the cells that take a number straight (the key's text). */
  readonly typed: Readonly<Record<string, string>>;
  readonly onType: (key: string, text: string) => void;
  /** Opens the adjustment of a row: its calculated figures (the value and the tax) in one box. */
  readonly onAdjust: (keys: readonly string[]) => void;
  /** Where an indicator's figure leads (the invoice list by VAT rate), or nothing. */
  readonly drillOf: (row: FormRow) => string | null;
}

const SOURCE_TONE: Readonly<Record<Source, 'blue' | 'green' | 'amber' | 'slate'>> = {
  computed: 'blue',
  derived: 'slate',
  manual: 'amber',
  previous: 'green',
};

/** Whether a row has an indicator that is typed straight in (no source) and the source says so now. */
const isEntry = (indicator: VatIndicator | undefined): boolean =>
  Boolean(indicator && ENTRY_KEYS.has(indicator.key) && indicator.source === 'manual');

function SourceChip({ indicator }: { readonly indicator: VatIndicator | undefined }): ReactElement | null {
  const { t } = useTranslation();
  if (!indicator) return null;
  return (
    <ToneChip tone={SOURCE_TONE[indicator.source]} bordered>
      {t(`vatReturn.source.${indicator.source}`)}
    </ToneChip>
  );
}

function Code({ indicator }: { readonly indicator: VatIndicator }): ReactElement {
  return <span className='font-mono text-xs text-muted-foreground'>{indicator.code}</span>;
}

/** The label of a row: the codes of its figures and the words, once. */
function RowLabel({
  row,
  byKey,
}: {
  readonly row: FormRow;
  readonly byKey: ReadonlyMap<string, VatIndicator>;
}): ReactElement {
  const { t } = useTranslation();
  const first = byKey.get(row.value ?? row.tax ?? '');
  const second = row.value && row.tax ? byKey.get(row.tax) : undefined;
  if (!first) return <span />;
  return (
    <span className={cn('flex min-w-0 flex-col gap-0.5', row.nested && 'ps-4')}>
      <span className='break-words'>
        {t(`vatReturn.label.${(row.value ?? row.tax)!}`)}
      </span>
      <span className='flex flex-wrap items-center gap-x-2'>
        <Code indicator={first} />
        {second ? <Code indicator={second} /> : null}
      </span>
    </span>
  );
}

/** One figure: the number (a link when it opens the invoices), or the box the person types it in. */
function Figure({
  indicator,
  props,
  href,
  fieldId,
  compactLabel,
}: {
  readonly indicator: VatIndicator | undefined;
  readonly props: FormTableProps;
  readonly href: string | null;
  readonly fieldId: string;
  readonly compactLabel?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useReportFormat();
  if (!indicator) return null;
  if (indicator.key === '21')
    return (
      <span className='font-medium'>
        {indicator.value ? t('vatReturn.noActivity.yes') : t('vatReturn.noActivity.no')}
      </span>
    );
  if (isEntry(indicator) && !props.readOnly) {
    const text = props.typed[indicator.key] ?? String(indicator.value || '');
    const problem = entryProblem(indicator.key, Number(text || 0), props.byKey);
    return (
      <span className='flex min-w-0 flex-col items-end gap-1'>
        <span className='w-full min-w-44'>
          <MoneyInput
            id={fieldId}
            label={compactLabel ?? indicator.code}
            value={text}
            invalid={problem !== null}
            describedBy={problem ? `${fieldId}-problem` : undefined}
            onChange={(next) => props.onType(indicator.key, next)}
            placeholder='0'
          />
        </span>
        {problem ? (
          <span id={`${fieldId}-problem`} role='alert' className='text-xs text-destructive'>
            {t(`vatReturn.entry.${problem}`)}
          </span>
        ) : null}
      </span>
    );
  }
  const text = format.money(indicator.value);
  const adjusted = indicator.adjustment !== 0;
  const body = (
    <span className={cn('tabular-nums whitespace-nowrap', adjusted && 'font-semibold')}>{text}</span>
  );
  return href ? (
    <Link
      to={href}
      data-slot='vat-drill'
      aria-label={t('vatReturn.drill.open', { code: indicator.code })}
      className='inline-flex pointer-coarse:min-h-11 items-center underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
    >
      {body}
    </Link>
  ) : (
    body
  );
}

/**
 * The adjustment cell of a row: what was added to each of its figures and ONE button that opens the box for the whole row (the value
 * and the tax together, with one reason). A pair of figures shows which is which by its code.
 */
function AdjustCell({
  keys,
  props,
}: {
  readonly keys: readonly string[];
  readonly props: FormTableProps;
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useReportFormat();
  const items = keys
    .map((key) => props.byKey.get(key))
    .filter((item): item is VatIndicator => Boolean(item && ADJUSTABLE_KEYS.has(item.key)));
  if (!items.length) return null;
  const codes = items.map((item) => item.code).join(', ');
  const changed = items.filter((item) => item.adjustment !== 0);
  return (
    <span className='flex flex-col items-end gap-1'>
      {changed.map((item) => (
        <span key={item.key} className='flex items-baseline justify-end gap-1.5 tabular-nums whitespace-nowrap'>
          {items.length > 1 ? <span className='font-mono text-xs text-muted-foreground'>{item.code}</span> : null}
          <span>
            {item.adjustment > 0 ? '+' : ''}
            {format.money(item.adjustment)}
          </span>
        </span>
      ))}
      {props.readOnly ? null : (
        <button
          type='button'
          data-slot='vat-adjust'
          aria-label={t('vatReturn.adjust.open', { code: codes })}
          className='inline-flex min-h-8 min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center gap-1 rounded-md border bg-background px-2 text-xs font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring'
          onClick={() => props.onAdjust(items.map((item) => item.key))}
        >
          <PencilLineIcon className='size-3.5' aria-hidden />
          {t('vatReturn.adjust.button')}
        </button>
      )}
    </span>
  );
}

/** The reason of an adjustment, once, under the row it belongs to. */
function Reasons({
  keys,
  byKey,
}: {
  readonly keys: readonly string[];
  readonly byKey: ReadonlyMap<string, VatIndicator>;
}): ReactElement | null {
  const { t } = useTranslation();
  const items = keys
    .map((key) => byKey.get(key))
    .filter((item): item is VatIndicator => Boolean(item?.adjustment && item.reason));
  if (!items.length) return null;
  return (
    <span className='flex flex-col text-xs text-muted-foreground'>
      {items.map((item) => (
        <span key={item.key} className='break-words'>
          {t('vatReturn.adjust.reasonLine', { code: item.code, reason: item.reason })}
        </span>
      ))}
    </span>
  );
}

/**
 * The 01/GTGT as the form is laid out (the mẫu's sections A to E): the indicator with its code, the value and the tax, the
 * adjustment with its button, the source chip. A table from 768px, one card for each row below it. A row with a figure that comes
 * from the invoices opens the invoice list by VAT rate; a figure with no source is a box to type in.
 */
export function FormTable(props: FormTableProps): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const rows = FORM_ROWS.filter((row) => props.byKey.has((row.value ?? row.tax)!));

  const cells = (row: FormRow, at: number) => {
    const value = row.value ? props.byKey.get(row.value) : undefined;
    const tax = row.tax ? props.byKey.get(row.tax) : undefined;
    const href = props.drillOf(row);
    const adjustKeys = [row.value, row.tax].filter((key): key is string => Boolean(key));
    const head = value ?? tax;
    return { value, tax, href, adjustKeys, head, at };
  };

  return (
    <div data-slot='vat-form' className='flex min-w-0 flex-col gap-4'>
      <div className='hidden overflow-x-auto rounded-lg border md:block'>
        <table className='w-full border-collapse text-sm'>
          <thead>
            <tr className='border-b bg-muted/40 text-xs text-muted-foreground'>
              <th scope='col' className='px-3 py-2 text-start font-medium'>{t('vatReturn.col.indicator')}</th>
              <th scope='col' className='border-s px-3 py-2 text-end font-medium'>{t('vatReturn.col.value')}</th>
              <th scope='col' className='border-s px-3 py-2 text-end font-medium'>{t('vatReturn.col.tax')}</th>
              <th scope='col' className='border-s px-3 py-2 text-end font-medium'>{t('vatReturn.col.adjustment')}</th>
              <th scope='col' className='border-s px-3 py-2 text-start font-medium'>{t('vatReturn.col.source')}</th>
            </tr>
          </thead>
          <tbody>
            {SECTIONS.map((section) => {
              const own = rows.filter((row) => row.section === section);
              if (!own.length) return null;
              return (
                <Fragment key={section}>
                  <tr className='border-b bg-muted/60'>
                    <th scope='colgroup' colSpan={5} className='px-3 py-2 text-start text-xs font-semibold'>
                      {t(`vatReturn.section.${section}`)}
                    </th>
                  </tr>
                  {own.map((row, index) => {
                    const c = cells(row, index);
                    return (
                      <tr
                        key={`${row.value}-${row.tax}`}
                        data-slot='vat-row'
                        data-code={`${row.value ?? ''}${row.tax ?? ''}`}
                        className={cn('border-b align-top', row.total && 'bg-muted/40 font-semibold')}
                      >
                        <td className='px-3 py-2'>
                          <span className='flex flex-col gap-0.5'>
                            <RowLabel row={row} byKey={props.byKey} />
                            <Reasons keys={c.adjustKeys} byKey={props.byKey} />
                          </span>
                        </td>
                        <td className='border-s px-3 py-2 text-end'>
                          <Figure
                            indicator={c.value}
                            props={props}
                            href={c.href}
                            fieldId={`${id}-${row.value}`}
                          />
                        </td>
                        <td className='border-s px-3 py-2 text-end'>
                          <Figure
                            indicator={c.tax}
                            props={props}
                            href={c.href}
                            fieldId={`${id}-${row.tax}`}
                          />
                        </td>
                        <td className='border-s px-3 py-2 text-end'>
                          <AdjustCell keys={c.adjustKeys} props={props} />
                        </td>
                        <td className='border-s px-3 py-2'>
                          <SourceChip indicator={c.head} />
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className='flex flex-col gap-4 md:hidden'>
        {SECTIONS.map((section) => {
          const own = rows.filter((row) => row.section === section);
          if (!own.length) return null;
          return (
            <section key={section} aria-label={t(`vatReturn.section.${section}`)} className='flex flex-col gap-2'>
              <h3 className='px-1 text-xs font-semibold text-muted-foreground'>{t(`vatReturn.section.${section}`)}</h3>
              {own.map((row, index) => {
                const c = cells(row, index);
                const figure = (indicator: VatIndicator | undefined, caption: string): ReactNode =>
                  indicator?.key === '21' ? (
                    <Figure indicator={indicator} props={props} href={null} fieldId={`${id}-m-21`} />
                  ) : indicator ? (
                    <span className='flex items-center justify-between gap-3'>
                      <span className='text-xs text-muted-foreground'>{caption}</span>
                      <Figure
                        indicator={indicator}
                        props={props}
                        href={c.href}
                        fieldId={`${id}-m-${indicator.key}`}
                        compactLabel={`${indicator.code}`}
                      />
                    </span>
                  ) : null;
                return (
                  <div
                    key={`${row.value}-${row.tax}`}
                    data-slot='vat-row'
                    data-code={`${row.value ?? ''}${row.tax ?? ''}`}
                    className={cn('flex flex-col gap-2 rounded-lg border bg-card p-3', row.total && 'bg-muted/50')}
                  >
                    <RowLabel row={row} byKey={props.byKey} />
                    {c.value ? figure(c.value, row.tax ? t('vatReturn.col.value') : t('vatReturn.col.amount')) : null}
                    {c.tax ? figure(c.tax, row.value ? t('vatReturn.col.tax') : t('vatReturn.col.amount')) : null}
                    <Reasons keys={c.adjustKeys} byKey={props.byKey} />
                    <span className='flex items-center justify-between gap-2'>
                      <SourceChip indicator={c.head} />
                      <AdjustCell keys={c.adjustKeys} props={props} />
                    </span>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
