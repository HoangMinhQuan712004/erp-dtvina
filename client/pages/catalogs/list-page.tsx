import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, UserRoundPen } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import { Link, useSearchParams } from 'react-router';

import {
  parseConditions,
  rememberChoices,
  type DataTableFilterField,
  type FilterOptionSource,
  isCompactPlace,
  useTablePlace,
} from '#components/data-table';
import { useFeatureOff } from '#lib/features';
import { CellStack } from '#components/data-table/cells';
import { ItemThumb } from '#components/item-photo';
import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { SegmentedFilter } from '#components/list-detail/tab-parts';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { RecordLink } from '#components/record-link';
import { dayText, momentText } from '#lib/day-text';
import { RowActions } from '#components/row-actions';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { hidesCode } from '#hooks/use-erp-settings';
import { usePageSearch } from '#hooks/use-page-search';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { useDocumentCan } from '../../routing/document-view-access.js';

import {
  subjectOf,
  useCatalogActions,
  useCatalogPermissions,
} from './actions.js';
import { canDisableCatalog, type CatalogConfig } from './config.js';
import { useCatalogNoun } from './noun.js';
import { formatAmount, textOf } from './form-model.js';
import { useCatalogLinks } from './links.js';
import { PriceBoard } from './price-board/index.js';
import { CommentCount, StateChip } from './list-controls.js';
import { OwnerCell } from './owner-cell.js';
import { OwnerTransferDialog } from '#components/owner-transfer/transfer-dialog';
import type { TransferRecord } from '#components/owner-transfer/model';
import { ACTIVE, activeConditions, stateOf } from './list-model.js';
import { commonFieldsOf } from './list-options.js';
// Project edition: dtvina, the BOM of a product, and its kind as a filter.
import { ownQuickTabs, useOwnColumns } from '../../project/dtvina/item-specs/product-list.js';
import { DynamicLinkText } from './dynamic-link.js';
import { SourceText } from './source-field.js';
import { catalogModule, type CatalogPlace } from './modules.js';
import { CatalogTreeView } from './tree/catalog-tree.js';
import { useCatalogConfig } from './visible-config.js';
import { useHiddenFields } from '#lib/features';

/** The width rules of a column (`ColumnMeta`): what it needs, its floor, and its place in the order columns leave. */
interface FitMeta {
  readonly wrap?: boolean;
  readonly autoHide?: number;
  readonly fitWidth?: number;
  readonly minWidth?: number;
}

/** The owner column's heading: short in a compact place, so it is never cut. */
function OwnerHeader(): ReactElement {
  const { t } = useTranslation();
  const compact = isCompactPlace(useTablePlace());
  return (
    <>
      {compact
        ? t('catalogs.common.ownerShort')
        : t('documents.columns.ownerId')}
    </>
  );
}

/** The records of the catalog a link field points to, looked up as the person types in the filter. */
function useLinkSources(config: CatalogConfig): {
  readonly sources: ReadonlyMap<string, FilterOptionSource>;
  /** How many answers have named a condition's records. */
  readonly named: number;
} {
  const api = useApiClient();
  const columns = useMemo(() => [...(config.filters ?? [])], [config.filters]);
  const sources = useMemo(
    () =>
      new Map(
        columns.map((field) => [
          field,
          {
            search: async (text: string, signal: AbortSignal) => {
              const { data } = await api.request<{
                data: { id: string; code: string; name: string }[];
              }>({
                path: `documents/${config.key}/options/${field}`,
                query: { purpose: 'filter', ...(text ? { search: text } : {}) },
                signal,
              });
              return data.map((item) => ({
                value: item.id,
                label: item.name,
              }));
            },
          },
        ]),
      ),
    [api, config.key, columns],
  );
  // A condition on a line's link arriving in the address (an item's "In price lists") names records no page of this
  // list brings: ask for them by id, so its chip reads their names.
  const [params] = useSearchParams();
  const filter = params.get('filter');
  const [named, setNamed] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    for (const condition of parseConditions(filter)) {
      const source = sources.get(condition.field);
      const ids = Array.isArray(condition.value) ? condition.value : [];
      if (!source || !condition.field.includes('.') || !ids.length) continue;
      void api
        .request<{ data: { id: string; code?: string; name: string }[] }>({
          path: `documents/${config.key}/options/${condition.field}`,
          query: { ids: ids.slice(0, 100).join(',') },
          signal: controller.signal,
        })
        .then(
          ({ data }) => {
            rememberChoices(
              source,
              data.map((item) => ({
                value: item.id,
                label: item.name,
              })),
            );
            setNamed((count) => count + 1);
          },
          () => undefined,
        );
    }
    return () => controller.abort();
  }, [api, config.key, filter, sources]);
  return useMemo(() => ({ sources, named }), [sources, named]);
}

/** "Cập nhật": how long ago the record changed; the full time and who changed it on hover (no avatar: the owner column has it). */
function Updated({
  record,
  name,
}: {
  readonly record: DocumentRecord;
  readonly name: string | undefined;
}): ReactElement | null {
  const { i18n } = useTranslation();
  const at = textOf(record.updatedAt);
  if (!at) return null;
  const full = momentText(at);
  return (
    <span
      className='flex items-center gap-2 whitespace-nowrap'
      title={name ? `${full}, ${name}` : full}
    >
      <time dateTime={at} className='text-muted-foreground'>
        {relativeTime(at, i18n.language)}
      </time>
    </span>
  );
}

/** Whether the list is empty only because every record is out of use, and what to say then. */
function EmptyList({
  place,
  config,
  context,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly context: DocumentListContext;
}): ReactElement | null {
  const { t } = useTranslation();
  const noun = useCatalogNoun()(config.key);
  const permissions = useCatalogPermissions(config.key);
  const noSales = useFeatureOff('sales');
  // Kế toán off: the asset categories hold no accounts and no depreciation books, so the words about them go.
  const noBooks = useFeatureOff('accounting');
  const tone = catalogModule(place.module).tone;
  const retired = useListData<{ data: { items: readonly unknown[] } }>(
    buildListPath(`documents/${config.key}/records`, {
      filter: JSON.stringify([{ field: ACTIVE, op: 'eq', value: false }]),
      limit: 1,
    }),
    { scopes: [`documents/${config.key}`] },
  );
  // Nothing until the second question is answered, so the sentence never changes under the reader.
  if (retired.loading && !retired.data) return null;
  if (retired.data?.data.items.length)
    return (
      <EmptyState
        variant='filtered'
        icon={config.icon}
        tone={tone}
        title={t('catalogs.common.noneInUse', { noun })}
        description={t('catalogs.common.noneInUseText', { noun })}
        actionLabel={t('catalogs.common.showRetired', { noun })}
        // The "Ngừng dùng" chip is what shows them now, not a condition on Trạng thái.
        onClearFilters={context.showCancelled}
      />
    );
  return (
    <EmptyState
      icon={config.icon}
      tone={tone}
      title={t(`catalogs.${config.key}.emptyTitle`)}
      description={
        permissions.create
          ? t(
              config.key === 'item' && noSales
                ? 'catalogs.item.emptyTextBuying'
                : config.key === 'assetCategory' && noBooks
                  ? 'catalogs.assetCategory.emptyTextNoBooks'
                  : `catalogs.${config.key}.emptyText`,
            )
          : t('catalogs.common.noCreate', { noun })
      }
    />
  );
}

/** The words under "Mặt hàng": with Bán hàng off they are what is bought and kept, never what is sold. */
function itemDescriptionKey(noSales: boolean, noGroups: boolean): string {
  if (noSales) return noGroups ? 'descriptionBuyingPlain' : 'descriptionBuying';
  return noGroups ? 'descriptionPlain' : 'description';
}

function CatalogList({
  place,
  config,
  switcher,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  /** The "Cây | Bảng" switch of a tree catalog. */
  readonly switcher?: ReactNode;
}): ReactElement {
  const hiddenFields = useHiddenFields(config.key);
  const { t, i18n } = useTranslation();
  const noGroups = useFeatureOff('itemGroup');
  const noSales = useFeatureOff('sales');
  const noBooks = useFeatureOff('accounting');
  const links = useCatalogLinks(place.module);
  const search = usePageSearch();
  const permissions = useCatalogPermissions(config.key);
  const actions = useCatalogActions(place);
  // A catalog named by its name has no code to show; a customer or supplier has one only while it is numbered by the series.
  const hideCode = hidesCode(config);
  const tone = catalogModule(place.module).tone;
  // A new object once names arrive, so the chips are drawn again.
  const linked = useLinkSources(config);
  const listPath = links.listPath(config.key) ?? '';
  const recordHref = useCallback(
    (record: DocumentRecord) => `${listPath}/${encodeURIComponent(record.id)}`,
    [listPath],
  );
  const [ownerRows, setOwnerRows] = useState<readonly TransferRecord[]>();
  // The names of the people the lists read so far hold: the box for many records names who holds each.
  const [ownerNames, setOwnerNames] = useState<Readonly<Record<string, string>>>({});
  const { setActive, duplicate, askDelete } = actions;
  // A catalog the vouchers fill (Số sê-ri) is read here: no add, edit, copy or delete (`CatalogConfig.readOnly`).
  const closed = config.readOnly === true;
  const update = permissions.update && !closed;
  const create = permissions.create && !closed;
  const copy = permissions.duplicate && !closed;
  const remove = permissions.delete && !closed;
  const changeOwner = useDocumentCan(config.key, 'changeOwner').can;

  /** The row's menu, the same on the table and on a phone's card; only what the viewer may do. */
  const rowMenu = useCallback(
    (record: DocumentRecord, query: string) => {
      const subject = subjectOf(record);
      return (
        <RowActions
          label={t('catalogs.common.actionsFor', {
            code: hideCode ? subject.name : subject.code,
          })}
          actions={[
            {
              key: 'open',
              label: t('catalogs.common.open'),
              render: (
                <Link to={{ pathname: recordHref(record), search: query }} />
              ),
            },
            create &&
              copy && {
                key: 'duplicate',
                label: t('docs.actions.duplicate'),
                onClick: () => void duplicate(subject),
              },
            update &&
              canDisableCatalog(config.key) && {
                key: 'active',
                label: t(
                  subject.active
                    ? 'catalogs.common.deactivate'
                    : 'catalogs.common.reactivate',
                ),
                onClick: () => void setActive(subject, !subject.active),
              },
            remove && {
              key: 'delete',
              label: t('docs.actions.delete'),
              destructive: true,
              onClick: () => askDelete(subject),
            },
          ]}
        />
      );
    },
    [
      t,
      recordHref,
      create,
      copy,
      update,
      remove,
      duplicate,
      setActive,
      askDelete,
      hideCode,
      config.key,
    ],
  );

  // An item is recognised by its picture: a fixed square before its name, a box while it has none.
  const thumbOf = useCallback(
    (record: DocumentRecord): ReactNode =>
      config.key === 'item' ? (
        <ItemThumb
          itemId={String(record.id)}
          fileId={textOf(record.imageFileId) || null}
        />
      ) : null,
    [config.key],
  );
  const ownColumns = useOwnColumns(config.key);
  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const byName = new Map(
        context.description.fields.map((field) => [field.name, field]),
      );
      const users = context.refs?.users;
      const counts = context.commentCounts;
      const cell = (name: string, record: DocumentRecord): ReactNode => {
        const field = byName.get(name);
        const value = textOf(record[name]);
        if (!field || !value) return null;
        if (field.type === 'catalog' && field.catalog) {
          const target = context.refs?.catalogs?.[field.catalog]?.[value];
          if (!target) return null;
          // A link is not a state, so it is text, never a chip: an account or a cost centre reads "112 Tiền gửi", number first.
          const full = target.number
            ? `${target.number} ${target.name}`
            : target.name;
          return (
            <span className='flex max-w-64 min-w-0 gap-2' title={full}>
              {target.number ? (
                <span className='shrink-0 text-muted-foreground tabular-nums'>
                  {target.number}
                </span>
              ) : null}
              {/* A name that does not fit takes a second line, as the name column does. */}
              <span className='min-w-0 line-clamp-2 break-words whitespace-normal'>
                {target.name}
              </span>
            </span>
          );
        }
        // The catalog a dimension is made of is a key (`warehouse`): its list shows the catalog's name, as the form does.
        const sourceMode = config.sourceFields?.[name];
        if (sourceMode) return <SourceText mode={sourceMode} value={value} />;
        // A document named by a type chosen beside it (the source of an auto repeat) reads as its number, never its id.
        if (field.dynamicLink)
          return (
            <DynamicLinkText
              type={config.key}
              field={name}
              target={textOf(record[field.dynamicLink.typeField])}
              value={value}
            />
          );
        if (field.type === 'date')
          return <span className='tabular-nums'>{dayText(value)}</span>;
        if (field.type === 'boolean')
          return t(
            value === 'true' ? 'dataTable.filter.yes' : 'dataTable.filter.no',
          );
        if (field.type === 'choice') {
          const option = field.options?.find((item) => item.value === value);
          return option ? t(option.title) : value;
        }
        if (
          config.money?.includes(name) ||
          config.days?.includes(name) ||
          config.rates?.includes(name)
        )
          return (
            <span className='tabular-nums'>
              {formatAmount(
                value,
                i18n.language,
                config.money?.includes(name) ? 2 : 6,
              )}
            </span>
          );
        const sub = config.columns.find((column) => column.field === name)?.sub;
        const under = sub ? textOf(record[sub]) : '';
        return under ? (
          <span className='flex max-w-96 min-w-0' title={under}>
            <CellStack
              primary={value}
              secondary={under}
              wrap={name === 'name'}
            />
          </span>
        ) : (
          <span
            className={cn(
              'block max-w-96',
              name === 'name'
                ? 'line-clamp-2 break-words whitespace-normal'
                : 'truncate',
            )}
            title={value}
          >
            {value}
          </span>
        );
      };
      // What a column needs, by what it holds: an amount, a phone number, a choice, a catalog link, other text.
      const fitOf = (name: string): FitMeta => {
        const field = byName.get(name);
        if (
          config.money?.includes(name) ||
          config.days?.includes(name) ||
          config.rates?.includes(name)
        )
          return { fitWidth: 110, minWidth: 96 };
        if (name === 'phone') return { fitWidth: 120, minWidth: 104 };
        // K57a: "Biến thể theo" holds "Thuộc tính mặt hàng"; "Biến thể của" holds the word "Biến thể" (the parent's code is on the record).
        if (name === 'variantBasedOn') return { fitWidth: 170, minWidth: 160 };
        if (name === 'variantOf') return { fitWidth: 110, minWidth: 96 };
        if (field?.type === 'catalog') return { fitWidth: 120, minWidth: 96 };
        if (field?.type === 'choice') return { fitWidth: 100, minWidth: 96 };
        return { fitWidth: 110, minWidth: 96 };
      };
      const column = (
        name: string,
        hidden: boolean,
        fit: FitMeta = {},
        own: Partial<
          Pick<ColumnDef<DocumentRecord>, 'header' | 'cell'> & {
            label: string;
            compact: boolean;
          }
        > = {},
      ): ColumnDef<DocumentRecord> => {
        const label =
          own.label ??
          t(byName.get(name)?.title ?? `documents.columns.${name}`);
        return {
          id: name,
          accessorFn: (record) => record[name],
          header: own.header ?? label,
          meta: {
            label,
            compact: own.compact,
            defaultHidden: hidden || undefined,
            ...fit,
            align:
              config.money?.includes(name) ||
              config.days?.includes(name) ||
              config.rates?.includes(name)
                ? 'end'
                : undefined,
          },
          cell:
            own.cell ??
            (name === 'variantOf'
              ? // The column holds the template's id: a variant says so in words, the parent is named on its own page.
                ({ row }) =>
                  row.original[name] ? t('k57.variants.isVariant') : null
              : ({ row }) => cell(name, row.original)),
        };
      };
      const codeLabel = t('documents.columns.code');
      const updatedLabel = t('catalogs.common.updated');
      const createdAt = column('createdAt', true);
      const createdBy = column('createdById', true);
      return [
        // An account or a cost centre is told apart by its number: the auto code stays in the data, not on the screen.
        ...(hideCode
          ? []
          : [
              {
                id: 'code',
                accessorFn: (record) => record.code,
                header: codeLabel,
                enableHiding: false,
                meta: { label: codeLabel, fitWidth: 96, minWidth: 96 },
                cell: ({ row }) => (
                  <span className='flex items-center gap-2 whitespace-nowrap'>
                    <RecordLink
                      to={{
                        pathname: recordHref(row.original),
                        search: context.search,
                      }}
                      className='tabular-nums'
                    >
                      {textOf(row.original.code)}
                    </RecordLink>
                    <CommentCount count={counts?.[row.original.id]} />
                  </span>
                ),
              } satisfies ColumnDef<DocumentRecord>,
            ]),
        // A column of a field the viewer's description leaves out (an information group they lack, such as the hour rate of a
        // workstation) is not drawn: no empty column and no raw key as its title.
        ...config.columns
          .filter((item) => byName.has(item.field))
          .map((item, index) =>
            column(
              item.field,
              false,
              {
                // The type's own columns after the name: the kept one stays, the others leave last-first.
                ...(item.field === 'name'
                  ? { fitWidth: 180, minWidth: 160, wrap: true }
                  : {
                      // The kept column leaves last of the optional ones: five columns that do not fit never overflow.
                      autoHide: item.keep ? -1 : index,
                      ...fitOf(item.field),
                    }),
              },
              // Without a code column the name opens the record and carries the comment count the code column carried.
              hideCode && item.field === 'name'
                ? {
                    cell: ({ row }) => (
                      <span className='flex min-w-0 items-center gap-2 whitespace-normal'>
                        {thumbOf(row.original)}
                        <RecordLink
                          to={{
                            pathname: recordHref(row.original),
                            search: context.search,
                          }}
                          className='line-clamp-2 min-w-0 break-words'
                        >
                          {textOf(row.original.name)}
                        </RecordLink>
                        <CommentCount count={counts?.[row.original.id]} />
                      </span>
                    ),
                  }
                : config.key === 'item' && item.field === 'name'
                  ? {
                      cell: ({ row }) => (
                        <span className='flex min-w-0 items-center gap-2'>
                          {thumbOf(row.original)}
                          <span className='min-w-0'>
                            {cell('name', row.original)}
                          </span>
                        </span>
                      ),
                    }
                  : {},
            ),
          ),
        ...ownColumns,
        // No status column while records out of use are hidden: every row would say "Đang dùng". The "Ngừng dùng" chip
        // brings the column with it (docs/design/accounting-ui.md, "Làm lại 4", luật 8).
        ...(context.inactiveHidden
          ? []
          : [
              column(
                'active',
                false,
                { fitWidth: 112, minWidth: 112 },
                {
                  label: t('catalogs.common.status'),
                  cell: ({ row }) => <StateChip record={row.original} />,
                },
              ),
            ]),
        // A compact place (under 720px) shows the avatar alone under a short heading; the name is its tooltip.
        ...(config.noOwner
          ? []
          : [
              column(
                'ownerId',
                false,
                { fitWidth: 160, minWidth: 140, wrap: true },
                {
                  compact: true,
                  header: OwnerHeader,
                  cell: ({ row }) => {
                    const owner = textOf(row.original.ownerId);
                    const name = owner ? users?.[owner] : undefined;
                    const subject = subjectOf(row.original);
                    return (
                      <OwnerCell
                        type={config.key}
                        record={subject}
                        id={owner || null}
                        name={name}
                        // The clickable name is the customers' own; every other catalog changes owners from the selection bar.
                        canChange={
                          config.key === 'customer' &&
                          changeOwner &&
                          !closed &&
                          row.original.active !== false
                        }
                      />
                    );
                  },
                },
              ),
            ]),
        ...(config.hidden ?? []).map((name) => column(name, true, fitOf(name))),
        {
          ...createdAt,
          cell: ({ row }) => {
            const at = textOf(row.original.createdAt);
            return at ? (
              <time dateTime={at} className='whitespace-nowrap tabular-nums'>
                {new Date(at).toLocaleDateString(i18n.language, {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </time>
            ) : null;
          },
        },
        {
          ...createdBy,
          cell: ({ row }) => users?.[textOf(row.original.createdById)] ?? null,
        },
        {
          id: 'updatedAt',
          accessorFn: (record) => record.updatedAt,
          header: updatedLabel,
          // Leaves first when the table is narrow: it is the least needed of the shown columns.
          meta: { label: updatedLabel, autoHide: 1000, fitWidth: 130 },
          cell: ({ row }) => (
            <Updated
              record={row.original}
              name={users?.[textOf(row.original.updatedById)]}
            />
          ),
        },
        {
          id: 'actions',
          enableHiding: false,
          enableSorting: false,
          meta: { label: t('catalogs.common.actions') },
          header: () => (
            <span className='sr-only'>{t('catalogs.common.actions')}</span>
          ),
          cell: ({ row }) => rowMenu(row.original, context.search),
        },
      ];
    },
    [
      t,
      i18n.language,
      config,
      recordHref,
      rowMenu,
      hideCode,
      thumbOf,
      changeOwner,
      closed,
      ownColumns,
    ],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const byName = new Map(
          context.description.fields.map((field) => [field.name, field]),
        );
        const pieces = (config.card ?? []).flatMap((name) => {
          const field = byName.get(name);
          const value = textOf(record[name]);
          if (!field || !value) return [];
          // A station with no hour rate yet says nothing about it.
          if (
            config.key === 'workstation' &&
            name === 'hourRate' &&
            Number(value) === 0
          )
            return [];
          if (field.type === 'catalog' && field.catalog) {
            const target = context.refs?.catalogs?.[field.catalog]?.[value];
            if (!target) return [];
            return [
              <span key={name} className='max-w-full truncate'>
                {target.number
                  ? `${target.number} ${target.name}`
                  : target.name}
              </span>,
            ];
          }
          if (field.dynamicLink)
            return [
              <span key={name} className='max-w-full truncate'>
                <DynamicLinkText
                  type={config.key}
                  field={name}
                  target={textOf(record[field.dynamicLink.typeField])}
                  value={value}
                />
              </span>,
            ];
          if (field.type === 'date')
            return [
              <span key={name} className='max-w-full truncate tabular-nums'>
                {dayText(value)}
              </span>,
            ];
          // A yes/no says its name when it is yes ("Là mẫu mặc định") and nothing when it is no; never a bare "true".
          if (field.type === 'boolean')
            return value === 'true'
              ? [
                  <span key={name} className='max-w-full truncate'>
                    {t(field.title ?? `documents.columns.${name}`)}
                  </span>,
                ]
              : [];
          // A money, days or rate figure is grouped like its table column and names itself: a bare "120.000" says nothing.
          if (
            config.money?.includes(name) ||
            config.days?.includes(name) ||
            config.rates?.includes(name)
          )
            return [
              <span key={name} className='max-w-full truncate tabular-nums'>
                {`${t(field.title ?? `documents.columns.${name}`)}: ${formatAmount(value, i18n.language, config.money?.includes(name) ? 2 : 6)}`}
              </span>,
            ];
          const option = field.options?.find((item) => item.value === value);
          const sourceMode = config.sourceFields?.[name];
          return [
            <span key={name} className='max-w-full truncate'>
              {sourceMode ? (
                <SourceText mode={sourceMode} value={value} />
              ) : option ? (
                t(option.title)
              ) : (
                value
              )}
            </span>,
          ];
        });
        return (
          <div
            data-slot='catalog-card'
            className='relative flex flex-col gap-1 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 items-center gap-2'>
              {/* The tick sits in the code's own row, so its centre is the code's (R4-4); under a finger its 44px hit area
                  grows outward from the 16px box. */}
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              {thumbOf(record)}
              {/* The link's overlay makes the whole card open the record; the menu stands above it. */}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(
                  hideCode
                    ? config.tree?.number
                      ? record[config.tree.number]
                      : record.name
                    : record.code,
                )}
              </RecordLink>
              {stateOf(record) !== 'active' ? (
                <StateChip record={record} size='sm' />
              ) : null}
              <CommentCount count={context.commentCounts?.[record.id]} />
              <span className='relative z-10 ml-auto'>{card.actions}</span>
            </div>
            {/* Without a number the name is already the link above: say it once. */}
            {hideCode && !config.tree?.number ? null : (
              <span className='pr-2 break-words'>{textOf(record.name)}</span>
            )}
            {pieces.length ? (
              <span className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pr-2 text-muted-foreground'>
                {pieces}
              </span>
            ) : null}
          </div>
        );
      },
    [t, i18n.language, config, recordHref, hideCode, thumbOf],
  );

  const filterFields = useCallback<DocumentListView['filterFields']>(
    (description, built) => {
      const byName = new Map(built.map((field) => [field.name, field]));
      const described = new Map([
        ...description.fields.map((field) => [field.name, field] as const),
        ...description.lines.flatMap((line) =>
          line.fields.map(
            (field) => [`${line.key}.${field.name}`, field] as const,
          ),
        ),
      ]);
      const status: DataTableFilterField = {
        name: ACTIVE,
        label: t('catalogs.common.status'),
        kind: 'string',
        operators: ['in'],
        options: [
          { value: 'true', label: t('catalogs.common.active') },
          { value: 'false', label: t('catalogs.common.inactive') },
        ],
      };
      const own = (config.filters ?? []).flatMap(
        (name): DataTableFilterField[] => {
          const field = byName.get(name);
          const info = described.get(name);
          if (!field || !info) return [];
          if (info.type === 'catalog')
            return [
              {
                ...field,
                source: linked.sources.get(name),
                operators: ['in', 'notIn'],
              },
            ];
          if (info.type === 'choice')
            return [
              {
                ...field,
                operators: ['in', 'notIn'],
                options: (info.options ?? []).map((option) => ({
                  value: option.value,
                  label: t(option.title),
                })),
              },
            ];
          return [field];
        },
      );
      const created = byName.get('createdAt');
      const owner = config.noOwner ? undefined : byName.get('ownerId');
      return [
        status,
        ...(owner ? [owner] : []),
        ...own,
        ...(created ? [created] : []),
      ];
    },
    [t, config, linked],
  );

  // The names a page came with keep a chosen record readable on its filter chip.
  const onRefs = useCallback<NonNullable<DocumentListView['onRefs']>>(
    (refs) => {
      const users = refs.users;
      if (users)
        setOwnerNames((known) =>
          Object.entries(users).every(([id, name]) => known[id] === name)
            ? known
            : { ...known, ...users },
        );
      for (const [name, source] of linked.sources) {
        const target = name.includes('.') ? undefined : name;
        const found = target ? refs.catalogs?.[target] : undefined;
        if (found)
          rememberChoices(
            source,
            Object.entries(found).map(([value, item]) => ({
              value,
              label: item.name,
            })),
          );
      }
    },
    [linked],
  );

  const header = (
    <PageHeader
      title={t(`catalogs.${config.key}.title`)}
      description={t(
        config.key === 'item'
          ? `catalogs.item.${itemDescriptionKey(noSales, noGroups)}`
          : config.key === 'assetCategory' && noBooks
            ? 'catalogs.assetCategory.descriptionNoBooks'
            : `catalogs.${config.key}.description`,
      )}
      icon={config.icon}
      tone={tone}
      primaryAction={
        create
          ? {
              label: t(`catalogs.${config.key}.new`),
              icon: Plus,
              render: <Link to={{ pathname: `${listPath}/new`, search }} />,
            }
          : undefined
      }
    />
  );

  const view: DocumentListView = {
    tableId: `catalogs.${config.key}`,
    // Under a common tab strip the page has no head block; "Thêm…" moves to the right end of the toolbar row.
    header: place.headless ? null : header,
    searchPlaceholder: t(
      config.searchHint ?? 'catalogs.common.searchPlaceholder',
    ),
    commentCounts: true,
    defaultSorting: config.defaultSort
      ? [{ id: config.defaultSort, desc: false }]
      : undefined,
    // A tree catalog's "Cây | Bảng" stays on the toolbar's row on every width.
    // Under a common tab strip "Thêm…" stands at the right end of the toolbar row. `viewSwitch` is the slot that stays on
    // the row on every width (a phone's "⋯" menu replaces `toolbar`), so the button is never lost on a phone.
    viewSwitch:
      place.headless && create ? (
        <>
          {switcher}
          <Button
            nativeButton={false}
            className='ml-auto'
            title={t(`catalogs.${config.key}.new`)}
            aria-label={t(`catalogs.${config.key}.new`)}
            render={<Link to={{ pathname: `${listPath}/new`, search }} />}
          >
            <Plus aria-hidden />
            <span className='max-lg:sr-only'>
              {t(`catalogs.${config.key}.new`)}
            </span>
          </Button>
        </>
      ) : (
        switcher
      ),
    selectOnDemand: true,
    quickTabs: ownQuickTabs(config.key, (path) => t(path)),
    hideByDefault: 'inactive',
    savedViews: true,
    // ERPNext's "in_standard_filter" fields, first in the Filter popover (they were boxes on the toolbar).
    common: commonFieldsOf(config.key).filter(
      (field) => !hiddenFields.field(field),
    ),
    bulkActions:
      changeOwner && !config.noOwner
        ? [
            {
              key: 'owner',
              label: t('ownerTransfer.title'),
              icon: UserRoundPen,
              onSelect: (picked) =>
                setOwnerRows(
                  picked.map((row) => {
                    const subject = subjectOf(row.original);
                    return {
                      id: subject.id,
                      code: subject.code,
                      name: subject.name,
                      ownerId: textOf(row.original.ownerId) || null,
                    };
                  }),
                ),
            },
          ]
        : undefined,
    columns,
    filterFields,
    serverConditions: (conditions, inactiveShown) =>
      activeConditions(conditions, inactiveShown),
    renderCard,
    onRefs,
    emptyState: (context) => (
      <EmptyList place={place} config={config} context={context} />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={config.icon}
        tone={tone}
        description={
          context.q
            ? context.conditions.length
              ? t('catalogs.common.noMatchBoth', {
                  q: context.q,
                  count: context.conditions.length,
                })
              : t('dataTable.noMatch.search', { q: context.q })
            : t('catalogs.common.noMatchFilters', {
                count: context.conditions.length,
              })
        }
        actionLabel={t('dataTable.clearSearchAndFilters')}
        onClearFilters={context.clear}
      />
    ),
  };

  const names = useMemo(
    () => [
      'code',
      ...config.columns.map((column) => column.field),
      ...(config.hidden ?? []),
      'active',
      ...(config.noOwner ? [] : ['ownerId']),
      'createdAt',
      'createdById',
      'updatedAt',
    ],
    [config],
  );

  return (
    <>
      <DocumentListPage
        key={config.key}
        type={config.key}
        columns={names}
        recordHref={recordHref}
        view={view}
      />
      {actions.dialog}
      <OwnerTransferDialog
        type={config.key}
        rows={ownerRows}
        ownerNames={ownerNames}
        onClose={() => setOwnerRows(undefined)}
      />
    </>
  );
}

/** The viewer's last choice of "Cây" or "Bảng" for a catalog, kept in the browser; a browser that keeps nothing forgets it. */
const viewKey = (key: string): string => `catalogs.treeView.${key}`;

function rememberedView(config: CatalogConfig): 'tree' | 'table' {
  try {
    const kept = window.localStorage.getItem(viewKey(config.key));
    if (kept === 'tree' || kept === 'table') return kept;
  } catch {
    // Nothing kept: the catalog's own start.
  }
  return config.tree?.view ?? 'table';
}

/** "Cây | Bảng": two views of one list. */
function ViewSwitch({
  value,
  onChange,
}: {
  readonly value: 'tree' | 'table';
  readonly onChange: (value: 'tree' | 'table') => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <SegmentedFilter
      label={t('catalogs.tree.viewLabel')}
      value={value}
      options={[
        { value: 'tree', label: t('catalogs.tree.viewTree') },
        { value: 'table', label: t('catalogs.tree.viewTable') },
      ]}
      onChange={onChange}
    />
  );
}

/** The list page of one catalog under one module; a tree catalog opens as a tree or a table by the viewer's choice. */
export function CatalogListPage({
  place,
}: {
  readonly place: CatalogPlace;
}): ReactElement {
  const config = useCatalogConfig(place.key);
  const [view, setView] = useState(() => rememberedView(config));
  // A project of short forms keeps prices in one table instead of a list of price lists (`price-board/`).
  if (useFeatureOff('fullEntry') && config.key === 'priceList')
    return <PriceBoard tone={catalogModule(place.module).tone} />;
  if (!config.tree) return <CatalogList place={place} config={config} />;
  const choose = (next: 'tree' | 'table'): void => {
    setView(next);
    try {
      window.localStorage.setItem(viewKey(config.key), next);
    } catch {
      // The choice holds for this visit only.
    }
  };
  const switcher = <ViewSwitch value={view} onChange={choose} />;
  const tree = { ...config, tree: config.tree };
  return view === 'tree' ? (
    <CatalogTreeView place={place} config={tree} switcher={switcher} />
  ) : (
    <CatalogList place={place} config={config} switcher={switcher} />
  );
}
