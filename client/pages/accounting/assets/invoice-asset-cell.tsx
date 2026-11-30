import { useMemo, type ReactElement } from 'react';

import { useRecordTexts } from '../deferred/use-record-texts.js';
import { AssetPicker, type PickedAsset, type PickerScope } from './asset-picker.js';

/**
 * The "Tài sản" cell of a sales invoice row (sales_invoice_item.json `asset`, sales_invoice.js `set_query("asset")`): the cards of the
 * row's item that are approved and not sold, scrapped or capitalised. The card picked brings what it is worth now, shown read-only under
 * the row; the server stores both figures again when the invoice is approved. The cell shows the number, never the id.
 */
export function InvoiceAssetCell({
  id,
  label,
  value,
  item,
  invalid,
  disabled,
  exclude,
  scope,
  onPick,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly item: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  /** Cards another row of the invoice already sells. */
  readonly exclude: readonly string[];
  /** Which cards the picker lists (`PICKER_FILTERS`); left out, the cards of `item` a sale may take. */
  readonly scope?: PickerScope;
  readonly onPick: (asset: PickedAsset | undefined) => void;
}): ReactElement {
  const wanted = useMemo(
    () => (value ? [{ type: 'asset', id: value }] : []),
    [value],
  );
  const number = useRecordTexts(wanted).get(`asset:${value}`) ?? '';
  return (
    <AssetPicker
      id={id}
      label={label}
      value={value}
      valueLabel={number}
      item={item}
      invalid={invalid}
      disabled={disabled}
      exclude={exclude}
      scope={scope}
      onPick={onPick}
    />
  );
}
