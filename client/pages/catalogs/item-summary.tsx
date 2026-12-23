import { useTranslation } from '@nocobase/i18n/client';
import { Link } from 'react-router';

import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { useTypeClosed } from '#lib/features';

import { useCatalogLinks } from './links.js';
import type { CatalogPlace } from './modules.js';

/**
 * "Có trong bảng giá: N" of an item (docs/design/catalogs.md, "Ngăn bản ghi"). Nothing while it is being counted, and
 * nothing for a viewer who may not read price lists. The number links to the price lists holding the item when
 * the viewer may open that list page.
 */
export function useItemSummary(
  bundle: RecordPageBundle | undefined,
  place: CatalogPlace,
  /** The count the screen's own read already answered (`null`: not theirs to see); left out, it is asked here. */
  known?: { readonly total: number; readonly capped: boolean } | null,
): readonly RecordSummaryItem[] {
  const { t, i18n } = useTranslation();
  const links = useCatalogLinks(place.module);
  const id = bundle ? String(bundle.record.id) : '';
  const filter = JSON.stringify([
    { field: 'items.item', op: 'in', value: [id] },
  ]);
  // No price lists with both Mua and Bán off.
  const noPriceLists = useTypeClosed('priceList');
  const counted = useListData<{
    data: { total?: number; totalCapped?: boolean };
  }>(
    buildListPath('documents/priceList/records', {
      filter,
      limit: 1,
      count: 'true',
    }),
    {
      active: known === undefined && id !== '' && !noPriceLists,
      scopes: ['documents/priceList'],
    },
  );
  const total =
    known === undefined
      ? counted.data?.data.total
      : noPriceLists
        ? undefined
        : known?.total;
  const capped =
    known === undefined ? counted.data?.data.totalCapped : known?.capped;
  if (!id || total === undefined) return [];
  // Rule 7: a derived cell says the meaning, not a zero.
  const text =
    total === 0
      ? t('catalogs.summary.priceListsNone')
      : t('catalogs.summary.priceListsCount', {
          count: total,
          formattedCount: `${total.toLocaleString(i18n.language)}${capped ? '+' : ''}`,
        });
  const list = links.listPath('priceList');
  return [
    {
      label: t('catalogs.summary.priceLists'),
      text,
      value:
        list && total > 0 ? (
          <Link
            to={{
              pathname: list,
              search: `?${new URLSearchParams({ filter })}`,
            }}
            className="relative underline underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5 pointer-coarse:after:content-['']"
          >
            {text}
          </Link>
        ) : (
          text
        ),
    },
  ];
}
