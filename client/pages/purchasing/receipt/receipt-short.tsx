import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { DatePicker } from '#components/date-picker';
import type { DocLineColumn } from '#components/document-form';
import type { CatalogRefs, DescribedField } from '#components/document-list';
import { Input } from '#components/ui/input';

import { DocControl } from '../../accounting/payments/doc-control.js';
import type { LineDraft } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { RECEIPT_KEY } from '../config.js';
import { numberOf } from '../model.js';

/** The boxes of the short goods receipt that the full form does not draw; its rules are in `receipt-short-model.ts`. */

type Values = Readonly<Record<string, string>>;

// ---- Cells -------------------------------------------------------------------------------------------------------------

/** A box that cannot be typed in on this line (a lot of an item with no lots, a reason with nothing rejected). */
function Off({ children }: { readonly children?: ReactNode }): ReactElement {
  return (
    <span
      data-slot='cell-off'
      aria-disabled
      className='flex h-8 w-full min-w-0 items-center truncate rounded-lg border border-border bg-muted/60 px-2.5 text-muted-foreground pointer-coarse:h-11'
    >
      {children}
    </span>
  );
}

export interface ShortCellContext {
  readonly values: Values;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly batchItems: ReadonlySet<string>;
  readonly serialItems: ReadonlySet<string>;
  readonly isAsset: boolean;
  readonly lineField: (name: string) => DescribedField | undefined;
  readonly errorOf: (name: string) => string | undefined;
  readonly set: (name: string, value: string) => void;
}

/**
 * The cells the short form draws its own way; `undefined` leaves the column to the full form's `renderCell`.
 */
export function ShortCell({
  row,
  column,
  index,
  context,
}: {
  readonly row: LineDraft;
  readonly column: DocLineColumn;
  readonly index: number;
  readonly context: ShortCellContext;
}): ReactElement | null {
  const { t } = useTranslation();
  const { idPrefix, lineField, errorOf } = context;
  const id = fieldId(idPrefix, `items-${index}-${column.key}`);
  const control = (
    name: string,
    more: { readonly shown?: string; readonly placeholder?: string } = {},
  ): ReactElement | null => {
    const field = lineField(name);
    if (!field) return null;
    return (
      <DocControl
        docType={RECEIPT_KEY}
        field={field}
        line='items'
        id={id}
        label={column.header}
        value={more.shown ?? row.values[name] ?? ''}
        onChange={(next) => context.set(name, next)}
        head={row.values}
        refs={context.refs}
        invalid={Boolean(errorOf(name))}
        clearable
        // A name is read whole (record-layout rule 22); the closed box shows one line unless told.
        clamp={3}
        className='w-full min-w-0'
        placeholder={more.placeholder}
      />
    );
  };
  switch (column.key) {
    case 'batch':
    case 'serial':
      return (
        <Off>{row.values[column.key === 'batch' ? 'batchNo' : 'serialNo']}</Off>
      );
    case 'mfgDate':
    case 'expDate': {
      const name =
        column.key === 'mfgDate' ? 'manufacturingDate' : 'expiryDate';
      if (!context.batchItems.has(row.values.itemCode ?? ''))
        return <Off>{row.values[name]}</Off>;
      return (
        <DatePicker
          id={id}
          label={column.header}
          value={row.values[name] ?? ''}
          onChange={(next) => context.set(name, next)}
          // Typed straight from the drum's label: "151226"; the calendar stays on its button.
          typable
          className='w-full min-w-0'
        />
      );
    }
    case 'reason': {
      if (!(numberOf(row.values.rejectedQty) > 0))
        return <Off>{row.values.rejectedReason}</Off>;
      const error = errorOf('rejectedReason');
      return (
        <span className='flex w-full min-w-0 flex-col gap-1'>
          <Input
            id={id}
            aria-label={column.header}
            aria-required
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            value={row.values.rejectedReason ?? ''}
            maxLength={255}
            onChange={(event) =>
              context.set('rejectedReason', event.target.value)
            }
            className='min-w-0 pointer-coarse:h-11'
          />
          {error ? (
            <span
              id={`${id}-error`}
              className='text-xs whitespace-normal text-destructive'
            >
              {t('receiptShort.reasonNeeded')}
            </span>
          ) : null}
        </span>
      );
    }
    case 'warehouse':
      // A machine goes to a place, not to a store.
      if (context.isAsset) return control('assetLocation');
      // A line in the common warehouse reads as following it (the server writes that warehouse into an empty line).
      return control('warehouse', {
        shown:
          row.values.warehouse === context.values.setWarehouse
            ? ''
            : row.values.warehouse,
        placeholder: t('receiptShort.followHead'),
      });
    case 'expenseAccount':
      return control('expenseAccount');
    case 'assetCategory':
    case 'assetLocation':
      return context.isAsset ? control(column.key) : <Off />;
    default:
      return null;
  }
}
