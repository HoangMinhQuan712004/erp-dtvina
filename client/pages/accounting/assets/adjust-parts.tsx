import { useMemo, useState, type ReactElement } from 'react';

import { RecordRefLink } from '#components/record-ref-link';
import { useOptionNames } from '#components/accounting-report/filters';

import { useRecordTexts } from '../deferred/use-record-texts.js';
import { AssetLink } from './asset-link.js';
import {
  AssetPicker,
  type PICKER_FILTERS,
  type PickedAsset,
} from './asset-picker.js';

/**
 * A card in a cell of the three documents of U-B20-3 (their `asset` cells are text columns that hold the card's id): a picker while the
 * document is being written, the card's number as a link when it is read. The card is never shown by its id.
 */
export function AdjustAssetCell({
  id,
  label,
  value,
  scope,
  editing,
  invalid,
  disabled,
  exclude,
  onPick,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly scope: keyof typeof PICKER_FILTERS;
  readonly editing: boolean;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly exclude?: readonly string[];
  readonly onPick: (asset: PickedAsset | undefined) => void;
}): ReactElement | null {
  const wanted = useMemo(
    () => (value ? [{ type: 'asset', id: value }] : []),
    [value],
  );
  const number = useRecordTexts(wanted).get(`asset:${value}`) ?? '';
  const [picked, setPicked] = useState<{ id: string; label: string }>();
  const shown =
    picked?.id === value && picked.label ? picked.label : number;
  if (!editing) return value ? <AssetLink id={value} /> : null;
  return (
    <AssetPicker
      id={id}
      label={label}
      value={value}
      valueLabel={shown}
      scope={scope}
      invalid={invalid}
      disabled={disabled}
      exclude={exclude}
      onPick={(asset) => {
        if (asset)
          setPicked({
            id: asset.id,
            label: `${asset.number} ${asset.assetName}`.trim(),
          });
        onPick(asset);
      }}
    />
  );
}

/** A name read once for an id of an options source (a category, a cost centre), as the cell of a read-only line shows it. */
// eslint-disable-next-line react-refresh/only-export-components -- a hook shared by the three screens of B20-4, one module per screen group.
export function useNamed(source: string, id: string): string {
  const names = useOptionNames(source, id ? [id] : []);
  const found = names.get(id);
  if (!found) return '';
  const record = found as { name?: string; number?: string };
  return [record.number, record.name].filter(Boolean).join(' ');
}

/** Another document by its number (never its id): a link to its page, "…" while it is being read, the kind of document if it cannot be. */
export function NumberLink({
  type,
  id,
  to,
  fallback,
}: {
  readonly type: string;
  readonly id: string;
  readonly to: string;
  readonly fallback: string;
}): ReactElement {
  const wanted = useMemo(() => [{ type, id }], [type, id]);
  const number = useRecordTexts(wanted).get(`${type}:${id}`);
  return <RecordRefLink to={to} number={number} fallback={fallback} />;
}
