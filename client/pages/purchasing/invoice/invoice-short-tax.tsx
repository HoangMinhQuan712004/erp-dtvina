import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { FootRow } from '#components/document-form/short-foot';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';

import {
  appliedTaxName,
  shortTaxName,
} from '#components/short-form/tax-names';
import { QuickTax } from '#components/short-form/quick-tax';
import { plain } from '../../accounting/invoices/calc.js';
import type { FieldKit } from '../../accounting/invoices/doc-fields.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import type { CatalogRefs } from '#components/document-list';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { INVOICE_KEY } from './goods-model.js';
import {
  editableTax,
  isTyped,
  machineTax,
  rateBases,
  shownTax,
  taxRowsOf,
  typedTax,
} from './invoice-short-model.js';

/**
 * "Thuế GTGT" of the short invoice: the rate of the whole invoice, its amount (typed over when the supplier's paper says
 * another), and whether it may be deducted. It takes the place of the tax table.
 */
export function ShortTax({
  kit,
  refs,
  idPrefix,
  draft,
  onChange,
  precision,
  money,
  invalid,
  docType = INVOICE_KEY,
  noDeductible = false,
  compact = false,
}: {
  /** One row without the "Thuế GTGT" word, for the strip of totals of a short form. */
  readonly compact?: boolean;
  /** The document whose template this is: the sales invoice draws the same row. */
  readonly docType?: string;
  /** A sale has nothing to deduct. */
  readonly noDeductible?: boolean;
  readonly kit: FieldKit;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly draft: () => CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  /** Decimals of the invoice's currency. */
  readonly precision: number;
  readonly money: (value: number) => string;
  readonly invalid: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const now = draft();
  const rows = taxRowsOf(now.lines.taxes ?? []);
  const one = editableTax(rows);
  const items = now.lines.items ?? [];
  const field = kit.field('taxesAndCharges');
  if (!field && !rows.length) return null;
  const machine = one ? machineTax(items, one, precision) : 0;
  const typed = isTyped(one);
  const setTax = (next: LineDraft): void => {
    const held = draft();
    onChange({
      ...held,
      lines: {
        ...held.lines,
        taxes: (held.lines.taxes ?? []).map((row) =>
          row.key === next.key ? next : row,
        ),
      },
    });
  };
  const label = field ? t(field.title) : t('doc.vat');
  const id = `${idPrefix}-taxesAndCharges`;
  const bases =
    one && !typed ? rateBases(now.lines.itemWiseTaxDetails ?? []) : [];
  const percent = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 4,
  });
  const deductible = one && one.values.vatDeductible !== 'false';
  // Lines that bear no tax ("Không chịu thuế", 0%) leave nothing to deduct (#274).
  const nothingToDeduct =
    !typed &&
    machine === 0 &&
    items.some(
      (row) => Number(row.values.qty) * Number(row.values.rate) !== 0,
    );
  const picked = now.values.taxesAndCharges ?? '';
  const chosen = String(refs?.[field?.catalog ?? '']?.[picked]?.name ?? '');
  const signed = (row: LineDraft): number =>
    shownTax(row.values) *
    (row.values.addDeductTax === 'deduct' ? -1 : 1);
  const picker = field ? (
    <DocControl
      docType={docType}
      field={field}
      id={id}
      label={label}
      value={picked}
      onChange={(next) => kit.set('taxesAndCharges', next)}
      head={now.values}
      refs={refs}
      invalid={invalid}
      placeholder={t('invoiceShort.noTax')}
      nameAs={(name) =>
        appliedTaxName(
          name,
          (now.lines.itemWiseTaxDetails ?? []).map((detail) => ({
            itemRow: detail.values.itemRow,
            rate: detail.values.rate,
          })),
          {
            rate: (value) => value,
            byLine: t('shortForms.frame.taxByLine'),
          },
        ) ?? (compact ? shortTaxName(name) : name)
      }
      className='w-full min-w-0'
      clamp={1}
    />
  ) : null;
  const amountBox = one ? (
    <NumberCell
      id={`${idPrefix}-taxAmount`}
      label={t('invoiceShort.taxAmount')}
      unit='money'
      value={typed ? (one.values.taxAmount ?? '') : plain(machine)}
      onChange={(next) => setTax(typedTax(one, next, machine))}
      className='pointer-coarse:h-11'
    />
  ) : null;
  const deductibleBox = one && !nothingToDeduct ? (
    <label className='flex min-h-6 items-center gap-2 pointer-coarse:min-h-11'>
      <Checkbox
        checked={deductible}
        onCheckedChange={(on) =>
          setTax({
            ...one,
            values: {
              ...one.values,
              vatDeductible: on ? 'true' : 'false',
            },
          })
        }
      />
      {t('invoiceShort.deductible')}
    </label>
  ) : null;
  const takeMachine = one ? (
    <span
      data-slot='tax-machine'
      title={t('invoiceShort.machine', { amount: money(machine) })}
      className='ml-auto flex items-center gap-1.5 text-13 text-muted-foreground tabular-nums'
    >
      <span data-slot='tax-machine-amount'>
        {t('invoiceShort.machine', { amount: money(machine) })}
      </span>
      <Button
        type='button'
        variant='link'
        size='sm'
        className='h-auto px-0 pointer-coarse:min-h-11'
        onClick={() => setTax(typedTax(one, '', machine))}
      >
        {t('invoiceShort.takeMachine')}
      </Button>
    </span>
  ) : null;
  const lineTax = kit.lineField('items', 'itemTaxTemplate');
  // The totals' box of a short form sets every line's "Thuế" at once; it is not a second tax (#191). An amount typed
  // over the old rate goes with it.
  const retax = (next: LineDraft[], cleared: boolean): void => {
    const held = draft();
    onChange({
      ...held,
      values: cleared ? { ...held.values, taxesAndCharges: '' } : held.values,
      lines: {
        ...held.lines,
        items: next,
        taxes: cleared
          ? []
          : (held.lines.taxes ?? []).map((row) =>
              one && typed && row.key === one.key
                ? typedTax(one, '', machine)
                : row,
            ),
      },
    });
  };
  const quick = lineTax ? (
    <QuickTax
      docType={docType}
      field={lineTax}
      id={id}
      head={now.values}
      refs={refs}
      invalid={invalid}
      items={items}
      details={(now.lines.itemWiseTaxDetails ?? []).map((detail) => ({
        itemRow: detail.values.itemRow,
        rate: detail.values.rate,
      }))}
      onItems={(next) => retax(next, false)}
      onClear={(next) => retax(next, true)}
    />
  ) : null;
  if (compact)
    return (
      <div data-slot='short-tax' className='flex min-w-0 items-center gap-3'>
        {quick ? (
          <div data-doc-field='taxesAndCharges' className='w-44 min-w-0'>
            {quick}
          </div>
        ) : field ? (
          <div
            data-doc-field='taxesAndCharges'
            className='w-44 min-w-0'
            title={chosen || undefined}
          >
            {picker}
          </div>
        ) : null}
        {one ? <div className='w-32'>{amountBox}</div> : null}
        {one && !noDeductible ? deductibleBox : null}
        {typed ? (
          takeMachine
        ) : one ? null : noDeductible ? (
          // Two rates on one sale: their sum, each one on hover; spelled out it ran over the total beside it.
          <span
            data-slot='tax-sum'
            className='tabular-nums'
            title={rows
              .map(
                (row) =>
                  `${row.values.description || row.values.accountHead || t('doc.vat')}: ${money(signed(row))}`,
              )
              .join(', ')}
          >
            {money(rows.reduce((sum, row) => sum + signed(row), 0))}
          </span>
        ) : (
          <span className='text-13 font-normal tabular-nums'>
            {rows
              .map(
                (row) =>
                  `${row.values.description || row.values.accountHead || t('doc.vat')}: ${money(signed(row))}`,
              )
              .join(', ')}
          </span>
        )}
      </div>
    );
  return (
    <div data-slot='short-tax' className='grid min-w-0 gap-2'>
      <div className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1'>
        <span>{t('doc.vat')}</span>
        {field ? (
          <div
            data-doc-field='taxesAndCharges'
            className='min-w-0 max-w-52 flex-1 basis-32'
            title={quick ? undefined : chosen || undefined}
          >
            {quick ?? picker}
          </div>
        ) : null}
        {one ? <div className='ml-auto w-36'>{amountBox}</div> : null}
      </div>
      {one ? (
        <div className='flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1'>
          {noDeductible ? null : deductibleBox}
          {typed ? (
            takeMachine
          ) : bases.length ? (
            <span className='ml-auto text-right text-13 text-muted-foreground tabular-nums'>
              {bases
                .map(({ rate, base }) =>
                  t('invoiceShort.rateOf', {
                    rate: percent.format(rate),
                    base: money(base),
                  }),
                )
                .join(', ')}
            </span>
          ) : null}
        </div>
      ) : (
        rows.map((row) => (
          <FootRow
            key={row.key}
            name={`tax-${row.key}`}
            label={
              row.values.description || row.values.accountHead || t('doc.vat')
            }
          >
            {money(signed(row))}
          </FootRow>
        ))
      )}
    </div>
  );
}
