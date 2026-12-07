import { Layers } from 'lucide-react';
import type { ReactElement } from 'react';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';

/**
 * The cell of an accounting dimension: a picker of the records of the catalog the dimension names. The list comes from
 * `GET /api/accounting/dimensions/:fieldname/options` (a voucher form's own route: the caller needs view on the voucher type, not on
 * the catalog the values come from, as every other picker of a form).
 */
export function DimensionPicker({
  fieldname,
  label,
  noun,
  voucherType,
  value,
  selected,
  onChange,
  disabled,
  invalid,
  clearable,
  id,
  describedBy,
  bare,
  emptyText,
  clamp,
}: {
  /** The dimension's `fieldname`: the cell of the voucher. */
  readonly fieldname: string;
  /** The dimension's name ("Phòng ban"), which is also the field's name. */
  readonly label: string;
  /** What the empty cell asks for ("Chọn Phòng ban"): the name without the row number the accessible label may carry. */
  readonly noun?: string;
  /** The voucher type the form edits (`salesInvoice`): the caller's right to view it opens the list. */
  readonly voucherType: string;
  readonly value: string;
  readonly selected?: Omit<CatalogOption, 'id'>;
  readonly onChange: (next: string) => void;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly clearable?: boolean;
  readonly id?: string;
  readonly describedBy?: string;
  readonly bare?: boolean;
  /** What an empty cell says ("Theo đầu chứng từ: Phòng kinh doanh"). */
  readonly emptyText?: string;
  /** The chosen name on this many lines at most (a band cell keeps one). */
  readonly clamp?: 1 | 2;
}): ReactElement {
  return (
    <CatalogPicker
      label={label}
      noun={noun ?? label}
      source={`accounting/dimensions/${fieldname}/options`}
      query={{ forType: voucherType }}
      value={value || null}
      selected={selected}
      onChange={(next) => onChange(next ?? '')}
      icon={Layers}
      tone='green'
      clearable={clearable ?? true}
      disabled={disabled}
      invalid={invalid}
      id={id}
      describedBy={describedBy}
      bare={bare}
      emptyText={emptyText}
      {...(clamp ? { clamp } : {})}
    />
  );
}
