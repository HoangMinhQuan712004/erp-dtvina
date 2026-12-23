import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';

/** A card the picker found, as the document list answers (only what a movement row takes from it). */
export interface PickedAsset {
  readonly id: string;
  readonly number: string;
  readonly assetName: string;
  readonly location: string;
  readonly custodian: string;
  /** What the card is worth now (`total_asset_cost`, `value_after_depreciation`): a sale row shows both. */
  readonly totalAssetCost: string;
  readonly valueAfterDepreciation: string;
  readonly assetQuantity: string;
  readonly serialNumber: string;
  /** The names the answer holds for the people and the locations of the card. */
  readonly names: {
    readonly users: Readonly<Record<string, string>>;
    readonly location: Readonly<Record<string, string>>;
  };
}

const SEARCH_DELAY_MS = 250;
/** The cards a movement may take: approved, and not sold, scrapped or capitalised (`validate_assets`). */
const MOVABLE = [
  { field: 'status', op: 'eq', value: 'approved' },
  {
    field: 'assetStatus',
    op: 'in',
    value: [
      'submitted',
      'partiallyDepreciated',
      'fullyDepreciated',
      'inMaintenance',
    ],
  },
];

/** The cards each document of B20-4 may take (asset_value_adjustment.js, asset_repair.js, asset_capitalization.js `set_query`). */
// eslint-disable-next-line react-refresh/only-export-components -- the filters are shared with the screens that use the picker.
export const PICKER_FILTERS = {
  // asset_value_adjustment.js `set_query("asset")`: an approved card that calculates depreciation.
  adjustable: [
    { field: 'status', op: 'eq', value: 'approved' },
    { field: 'calculateDepreciation', op: 'eq', value: true },
  ],
  // asset_repair.js `set_query("asset")`: an approved card.
  repairable: [{ field: 'status', op: 'eq', value: 'approved' }],
  // The target of a capitalisation: a composite card still a draft.
  compositeDraft: [
    { field: 'status', op: 'eq', value: 'draft' },
    { field: 'assetType', op: 'eq', value: 'compositeAsset' },
  ],
  // The cards a capitalisation consumes: not draft, scrapped, sold or capitalised.
  consumable: [
    { field: 'status', op: 'eq', value: 'approved' },
    {
      field: 'assetStatus',
      op: 'in',
      value: [
        'submitted',
        'partiallyDepreciated',
        'fullyDepreciated',
        'outOfOrder',
      ],
    },
  ],
} as const;

export type PickerScope = keyof typeof PICKER_FILTERS;

interface ListAnswer {
  readonly data: {
    readonly items: readonly Record<string, unknown>[];
    readonly refs?: {
      readonly users?: Record<string, string>;
      readonly catalogs?: {
        readonly location?: Record<string, { readonly name: string }>;
      };
    };
  };
}

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/**
 * Picks one approved asset card by its number or name: the search runs on the card list (`GET /api/documents/asset/records`), twenty at a
 * time, and the card chosen comes back whole so the movement row can take its place and its person (asset_movement.js `asset`).
 */
export function AssetPicker({
  id,
  label,
  value,
  valueLabel,
  invalid,
  disabled,
  exclude = [],
  item,
  scope,
  onPick,
  placeholder,
}: {
  readonly id: string;
  readonly label: string;
  /** The chosen card's id. */
  readonly value: string;
  /** What the closed field reads for the chosen card ("TS-2026-00005 Máy cắt"). */
  readonly valueLabel: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  /** Cards another row of the movement already holds. */
  readonly exclude?: readonly string[];
  /** Only the cards of this item (a sales row's `asset` query: asset.item_code = the row's item). */
  readonly item?: string;
  /** Which cards the picker lists (`PICKER_FILTERS`); left out, the ones a movement may take. */
  readonly scope?: keyof typeof PICKER_FILTERS;
  readonly onPick: (asset: PickedAsset | undefined) => void;
  /** The closed field's words while nothing is chosen. */
  readonly placeholder?: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{
    query: string;
    items: readonly PickedAsset[];
  }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<ListAnswer>({
          path: 'documents/asset/records',
          query: {
            filter: JSON.stringify(
              item && !scope
                ? [...MOVABLE, { field: 'itemCode', op: 'eq', value: item }]
                : scope
                  ? PICKER_FILTERS[scope]
                  : MOVABLE,
            ),
            limit: '20',
            sort: 'number',
            ...(search.trim() ? { q: search.trim() } : {}),
          },
          signal: controller.signal,
        })
        .then(
          ({ data }) => {
            setFailed(false);
            setResult({
              query: search,
              items: data.items.map((row) => ({
                id: text(row.id),
                number: text(row.number),
                assetName: text(row.assetName),
                location: text(row.location),
                custodian: text(row.custodian),
                totalAssetCost: text(row.totalAssetCost),
                valueAfterDepreciation: text(row.valueAfterDepreciation),
                assetQuantity: text(row.assetQuantity),
                serialNumber: text(row.serialNumber),
                names: {
                  users: data.refs?.users ?? {},
                  location: Object.fromEntries(
                    Object.entries(data.refs?.catalogs?.location ?? {}).map(
                      ([key, found]) => [key, found.name],
                    ),
                  ),
                },
              })),
            });
          },
          () => {
            if (!controller.signal.aborted) setFailed(true);
          },
        );
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, item, open, scope, search]);

  const known = useMemo(() => {
    const map = new Map<string, PickedAsset>();
    for (const item of result?.items ?? []) map.set(item.id, item);
    return map;
  }, [result]);
  const held = new Set(exclude);
  const items = [
    ...new Set([
      ...(value ? [value] : []),
      ...(result?.items ?? [])
        .map((item) => item.id)
        .filter((item) => !held.has(item)),
    ]),
  ];
  const nameOf = (asset: string): string => {
    const found = known.get(asset);
    return found
      ? `${found.number} ${found.assetName}`.trim()
      : asset === value
        ? valueLabel
        : asset;
  };
  const loading = open && result?.query !== search && !failed;
  const summary = value
    ? valueLabel
    : (placeholder ?? t('accounting.assetMovementScreen.pickAsset'));

  return (
    <Combobox
      items={items}
      filter={null}
      itemToStringLabel={nameOf}
      value={value || null}
      disabled={disabled}
      open={open}
      onOpenChange={setOpen}
      onInputValueChange={(next) => setSearch(next)}
      onValueChange={(next) => {
        const chosen = typeof next === 'string' ? known.get(next) : undefined;
        onPick(chosen);
      }}
    >
      <ComboboxTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        render={
          <Button
            variant='outline'
            className='w-full justify-between font-normal pointer-coarse:min-h-11'
          />
        }
      >
        <span
          className={
            value
              ? 'min-w-0 truncate'
              : 'min-w-0 truncate text-muted-foreground'
          }
          title={summary}
        >
          {summary}
        </span>
      </ComboboxTrigger>
      <ComboboxContent>
        <ComboboxInput
          aria-label={t('accounting.assetMovementScreen.searchAsset')}
          placeholder={t('accounting.assetMovementScreen.searchAsset')}
          showTrigger={false}
        />
        <ComboboxEmpty>
          {failed
            ? t('org.picker.failed')
            : loading
              ? t('org.picker.loading')
              : t('accounting.assetMovementScreen.noAsset')}
        </ComboboxEmpty>
        <ComboboxList>
          {(asset: string) => {
            const option = known.get(asset);
            return (
              <ComboboxItem key={asset} value={asset}>
                <Factory aria-hidden className='size-4 text-muted-foreground' />
                <span className='flex min-w-0 flex-col'>
                  <span className='truncate'>
                    {option
                      ? `${option.number} ${option.assetName}`.trim()
                      : valueLabel}
                  </span>
                  {option?.location ? (
                    <span className='truncate text-xs text-muted-foreground'>
                      {option.names.location[option.location] ?? ''}
                    </span>
                  ) : null}
                </span>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
