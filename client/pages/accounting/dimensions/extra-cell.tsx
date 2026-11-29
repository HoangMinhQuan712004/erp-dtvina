import { FolderKanban } from 'lucide-react';
import type { ReactElement } from 'react';

import { LinkPicker } from '../../catalogs/link-picker.js';
import { DimensionPicker } from './dimension-picker.js';

/**
 * A dimension or project cell for a screen that holds its values by hand, outside the document form (the opening invoices tool):
 * a dimension is the picker of its slot, the project a picker of the project catalog. Both list through the voucher type the tool
 * makes (`salesInvoice`, `purchaseInvoice`), so the caller needs only the right to view that.
 */
export function ExtraCell({
  name,
  label,
  noun,
  voucherType,
  value,
  onChange,
  disabled,
  invalid,
  id,
}: {
  /** `dimension1` to `dimension5`, or `project`. */
  readonly name: string;
  readonly label: string;
  /** The placeholder's noun when `label` carries a row number ("Dự án 1"): "Chọn dự án", never "Chọn dự án 1". */
  readonly noun?: string;
  readonly voucherType: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly id: string;
}): ReactElement {
  const slot = /^dimension([1-5])$/u.exec(name);
  if (slot)
    return (
      <DimensionPicker
        slot={Number(slot[1])}
        label={label}
        noun={noun}
        voucherType={voucherType}
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        invalid={invalid}
      />
    );
  return (
    <LinkPicker
      target='project'
      id={id}
      label={label}
      noun={(noun ?? label).toLocaleLowerCase()}
      source={`documents/${voucherType}/options/project`}
      noCreate
      value={value || null}
      onChange={(next) => onChange(next ?? '')}
      disabled={disabled}
      invalid={invalid}
      clearable
      icon={FolderKanban}
      tone='green'
    />
  );
}
