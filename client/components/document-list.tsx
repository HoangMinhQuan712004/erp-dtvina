import { resolveListState, useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Table as TableInstance } from '@tanstack/react-table';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { FileSpreadsheetIcon, FunnelXIcon, PrinterIcon } from 'lucide-react';
import { Outlet } from 'react-router';

import {
  DataTable,
  DataTableSearch,
  rememberChoices,
  toServerConditions,
  useChoiceLabel,
  type DataTableBulkAction,
  type DataTableFilterField,
  type DataTableProps,
  type FilterCondition,
  type FilterOptionSource,
  type ServerCondition,
} from '#components/data-table';
import { useRegisterListSearch } from '#components/command-palette';
import { ExcelExportMenu } from '#components/excel/export-menu';
import { importFieldTitles } from '#components/excel/template';
import { useExcelExport } from '#components/excel/use-excel-export';
import { documentNumber, usePrintTemplates } from '#components/print/model';
import { usePrint } from '#components/print/use-print';
import { useExcelTypes } from '#components/excel/model';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { EmptyState } from '#components/empty-state';
import { ListFeedback, ListFeedbackActions } from '#components/list-feedback';
import {
  tabConditions,
  useToolbarUrlState,
  type ConditionSuggestion,
  type QuickTabsDeclaration,
  type ToggleDeclaration,
} from '#components/list-toolbar';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader, type PageHeaderProps } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { rememberSequence } from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { useKeptCount, useShownCount } from '#hooks/use-kept-count';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageNavigate } from '#hooks/use-page-navigate';
import { usePageSearch, usePageSearchParams } from '#hooks/use-page-search';
import { prefetchTableSettings } from '#hooks/use-table-settings';
import { useDocumentSources } from '#hooks/use-organization-sources';
import {
  readTableUrlState,
  useTableFilterUrlState,
  useTableUrlState,
} from '#hooks/use-table-url-state';
import { useVisibleDescription } from '#lib/visible-type';

/** A field as `GET /api/documents/:type` describes it. */
export interface DescribedField {
  readonly name: string;
  /** A catalog link and a fixed choice are described by their own types, with `catalog` or `options`. */
  readonly type:
    | 'string'
    | 'text'
    | 'integer'
    | 'decimal'
    | 'boolean'
    | 'date'
    | 'datetime'
    | 'catalog'
    | 'choice';
  /** A translation key. */
  readonly title: string;
  readonly common: boolean;
  readonly filterable: boolean;
  readonly searchable: boolean;
  readonly ref?: 'user' | 'unit';
  readonly group?: string;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly min?: number;
  readonly max?: number;
  /** The catalog a link field points to, such as `itemGroup`. */
  readonly catalog?: string;
  /** A string field holding the id of a record of the catalog the type field names (`party` by `partyType`). */
  readonly dynamicLink?: {
    readonly typeField: string;
    readonly targets: readonly string[];
  };
  /** The choices of a choice field; `title` is a translation key. */
  readonly options?: readonly {
    readonly value: string;
    readonly title: string;
  }[];
  readonly default?: string;
}

/** What `GET /api/documents/:type` answers: the type as a list page sees it, for the caller. */
export interface DocumentTypeDescription {
  readonly key: string;
  readonly kind: 'document' | 'catalog';
  readonly title: string;
  readonly subsystem: string;
  readonly statuses: readonly string[];
  /** Documents only: what sending a draft on is called. */
  readonly submitLabel?: 'submit' | 'confirm';
  readonly fields: readonly DescribedField[];
  readonly lines: readonly {
    readonly key: string;
    readonly title: string;
    readonly fields: readonly DescribedField[];
    /** The line fields no two lines may share. */
    readonly unique?: readonly string[];
  }[];
}

export type DocumentRecord = Readonly<Record<string, unknown>> & {
  readonly id: string;
};

interface RecordsPage {
  readonly items: readonly DocumentRecord[];
  /** A record follows this page. */
  readonly hasMore: boolean;
  /** Counted only on the first page or when asked (`count=true`); the list keeps it while it turns pages. */
  readonly total?: number;
  readonly totalCapped?: boolean;
  /** Names of the people and units the page's id fields hold (`GET /api/documents/:type/records`). */
  readonly refs?: {
    readonly users: Readonly<Record<string, string>>;
    readonly units: Readonly<Record<string, string>>;
    readonly catalogs?: CatalogRefs;
  };
  /** Comments of each row's record, by id; only when the view asked (`commentCounts`). Records with none are absent. */
  readonly commentCounts?: Readonly<Record<string, number>>;
}

/** The records a page's catalog links point to, by catalog and then id. */
export type CatalogRefs = Readonly<
  Record<
    string,
    Readonly<
      Record<
        string,
        {
          readonly code: string;
          readonly name: string;
          readonly active: boolean;
          /** An account's or cost centre's number; the record reads "112 Tiền gửi", number first. */
          readonly number?: string | null;
          /** An account's root (`asset`, `liability`…): the picker colours the number by it. */
          readonly rootType?: string | null;
          /** An item kept in stock; false for a service. */
          readonly stock?: boolean;
        }
      >
    >
  >
>;

/**
 * The fields named in a search box's hint: as many as fit a phone's box with the words before them ("Tìm theo ", about 20
 * characters in all, as the box shares its row with "Lọc" and the menu) and at least one. A hint that runs past the box is cut
 * mid-word by the browser (owner's review 2026-11-28, "Tìm theo Số, Số th"; U-B17 round 3, "Tìm theo Số, Số tham…"), and a label
 * never ends in "…", so the fields that do not fit are left out, not marked.
 */
const HINT_ROOM = 20;
function searchHint(fields: readonly string[], prefix: number): string {
  const shown: string[] = [];
  for (const field of fields) {
    if (
      shown.length > 0 &&
      prefix + [...shown, field].join(', ').length > HINT_ROOM
    )
      break;
    shown.push(field);
  }
  return shown.join(', ');
}

/** What a list asks of the list toolbar (docs/design/accounting-ui.md, "Làm lại 3"); every option is off unless given. */
export type ListToolbarOptions = Pick<
  DocumentListView,
  'quickTabs' | 'hideByDefault' | 'common' | 'suggestions' | 'savedViews'
>;

/** The money columns a screen draws itself; each one shows only where the description still names its field. */
const MONEY_COLUMNS = new Set([
  'totalAmount',
  'differenceAmount',
  'totalCharges',
  'netTotal',
  'grandTotal',
]);

/** What a list's own view reads of the page, to build its columns and bodies. */
export interface DocumentListContext {
  readonly description: DocumentTypeDescription;
  readonly refs: RecordsPage['refs'];
  /** How many comments each listed record has, by id; undefined until the page is read or when not asked for. */
  readonly commentCounts: RecordsPage['commentCounts'];
  /** The ids of the records on the page now, for a view that reads one figure query for them all. */
  readonly pageIds: readonly string[];
  /** The list's query string, to keep on a link into a record. */
  readonly search: string;
  /** The text searched for and the applied conditions. */
  readonly q: string;
  readonly conditions: readonly FilterCondition[];
  /** Clears the search and every condition. */
  readonly clear: () => void;
  readonly setConditions: (conditions: readonly FilterCondition[]) => void;
  /** The list hides cancelled documents and the "Đã huỷ" chip is off. */
  readonly cancelledHidden: boolean;
  /** A catalog list hides the records out of use and the "Ngừng dùng" chip is off (R4 job 3). */
  readonly inactiveHidden: boolean;
  /** Turns the "Đã huỷ" chip on. */
  readonly showCancelled: () => void;
}

/**
 * A kind of list that draws the generic one its own way (the catalogs, docs/design/catalogs.md): its heading, cells,
 * filter fields, phone card and empty bodies. The query, URL state, paging, export and row opening stay here.
 */
export interface DocumentCardParts {
  readonly title?: (record: DocumentRecord) => ReactNode;
  readonly body: (
    record: DocumentRecord,
    context: {
      readonly refs: DocumentListContext['refs'];
      readonly pageIds: readonly string[];
    },
  ) => ReactNode;
}

export interface DocumentListView {
  /** A sentence under the table: how many of how many are shown and what stands first (the delivery list). */
  readonly footnote?: (counts: {
    readonly shown: number;
    readonly total: number | undefined;
  }) => ReactNode;
  /** Where column settings are kept; by default `documents.<key>`. */
  readonly tableId: string;
  readonly header: ReactNode;
  readonly searchPlaceholder: string;
  readonly columns: (
    context: DocumentListContext,
  ) => ColumnDef<DocumentRecord>[];
  readonly filterFields: (
    description: DocumentTypeDescription,
    fields: readonly DataTableFilterField[],
  ) => DataTableFilterField[];
  /** The conditions sent, from the applied ones, such as a default one the URL does not hold. */
  readonly serverConditions: (
    conditions: ServerCondition[],
    /** The "Ngừng dùng" chip is on (or the list has none): records out of use are asked for too. */
    inactiveShown: boolean,
  ) => ServerCondition[];
  /** Cards are memoised by what this returns: it must change only when what a card reads does. */
  readonly renderCard: (
    context: DocumentListContext,
  ) => NonNullable<DataTableProps<DocumentRecord>['renderCard']>;
  /** Hands the page's names to whatever else shows them, such as the filter's chosen values. */
  readonly onRefs?: (refs: NonNullable<DocumentListContext['refs']>) => void;
  /** The order a list starts in until the person picks one; without it the server's own (newest first, best match). */
  readonly defaultSorting?: { id: string; desc: boolean }[];
  /** Ask the server for the rows' comment counts (`comments=true`): one grouped read for the page. */
  readonly commentCounts?: boolean;
  /**
   * Quick tabs above the toolbar (docs/design/accounting-ui.md, "Làm lại 3"): one value of the one field the list is read by,
   * each tab holding its conditions. **Delete this declaration to turn the tabs off**; nothing else changes.
   */
  readonly quickTabs?: QuickTabsDeclaration;
  /**
   * Cancelled documents are left out until a person turns on the "Đã huỷ" chip: a list setting, not a condition, so it
   * never shows as a condition chip. Without it the list asks for every document, as before. `'inactive'` is the
   * catalogs' counterpart, the "Ngừng dùng" chip: records out of use are left out until it is on, which also shows the
   * status column (docs/design/accounting-ui.md, "Làm lại 4", luật 8).
   */
  readonly hideByDefault?: 'cancelled' | 'inactive';
  /** The fields "Lọc" lists first, in the order a reader thinks in; the rest stay under "Thêm N trường". */
  readonly common?: readonly string[];
  /** Up to three one-click conditions at the head of "Lọc". */
  readonly suggestions?: readonly ConditionSuggestion[];
  /** Saved filters (the person's own, kept with the column settings). On when the list has the list toolbar. */
  readonly savedViews?: boolean;
  /** A control that stays on the toolbar's row on every width, such as a tree catalog's "Cây | Bảng" switch. */
  readonly viewSwitch?: ReactNode;
  /** Phone cards carry no checkbox until "Chọn nhiều" (docs/design/accounting-ui.md, "Làm lại 4"). */
  readonly selectOnDemand?: boolean;
  /** Controls after the filter button, such as quick filters and a sort choice. */
  readonly toolbar?: (
    table: TableInstance<DocumentRecord>,
    context: DocumentListContext,
  ) => ReactNode;
  /** Actions on the picked rows, before the export's; the viewer's allowed ones only. */
  readonly bulkActions?: readonly DataTableBulkAction<DocumentRecord>[];
  readonly emptyState: (context: DocumentListContext) => ReactNode;
  readonly noResultsState: (context: DocumentListContext) => ReactNode;
}

/** Where a list looks up the people and the units its filters offer. */
export type { DocumentListSources } from '#hooks/use-organization-sources';

/** A column a screen adds beside the type's fields, read from somewhere else than the record; never sorted. */
export interface DocumentExtraColumn {
  readonly id: string;
  readonly title: string;
  readonly cell: (
    record: DocumentRecord,
    pageIds: readonly string[],
  ) => ReactNode;
}

export interface DocumentListPageProps {
  /** The registered type's key, such as `salesOrder`. */
  readonly type: string;
  /** The heading's translation key, when the screen calls the type by another word than its description. */
  readonly titleKey?: string;
  /** The tile before the heading, where the screen's design draws one. */
  readonly headIcon?: Pick<PageHeaderProps, 'icon' | 'tone'>;
  /** A type's own words on the generic card of a phone: what heads it and the lines under the head. */
  readonly cardParts?: DocumentCardParts;
  /** The fields shown as columns, in order; by default the number, status, the type's own fields, owner, unit, date. */
  readonly columns?: readonly string[];
  /**
   * The record's address, for the number to link to and a click on its row to open; plain text when omitted. Declare
   * the record's `DocumentRecordDrawer` there, as this list's child route (docs/design/drawer.md, "Chứng từ và danh
   * mục"): the drawer opens over the list, which this page keeps rendering through its outlet.
   */
  readonly recordHref?: (record: DocumentRecord) => string;
  /** The people and unit lookups; by default the type's own pickers (see `useDocumentSources`). */
  readonly sources?: { user?: FilterOptionSource; unit?: FilterOptionSource };
  /** The "new record" button: a square "+" on a phone, beside the name. */
  readonly primaryAction?: PageHeaderProps['primaryAction'];
  /** Page actions beside the title, such as "New". */
  readonly actions?: ReactNode;
  readonly view?: DocumentListView;
  /** The list toolbar's options for a list that has no `view` of its own (the journal entries). */
  readonly listToolbar?: ListToolbarOptions;
  /** A cell drawn by the screen instead of the generic one, by field name (an asset card's state in its own colour). */
  readonly cellOf?: DocumentCellRenderers;
  /** Columns after the first one. */
  readonly extraColumns?: readonly DocumentExtraColumn[];
  /** Fields whose column starts hidden; "Cài đặt cột" brings them back. */
  readonly hiddenColumns?: readonly string[];
}

/** Cells a screen draws itself, by field name. */
export type DocumentCellRenderers = Readonly<
  Record<string, (record: DocumentRecord) => ReactNode>
>;

const PAGE_SIZES = [20, 50, 100] as const;

/** A plain value as text; anything else, which a list cell should not hold, as JSON. */
function asText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return String(value);
  return JSON.stringify(value);
}

function isStatus(value: unknown): value is DocumentStatus {
  return DOCUMENT_STATUSES.includes(value as DocumentStatus);
}

/**
 * The list of one document type or catalog, built from what `GET /api/documents/:type` says the caller may see
 * (build-plan.md, 6i): its columns, its search box when it has searchable fields and the "Filter" popover with the
 * document's fields and each line table's. The search, the conditions, the sort and the page live on
 * the URL; every applied change is one request to `GET /api/documents/:type/records`.
 *
 * It is a component, not a route: a type's page renders it once the type exists.
 */
export function DocumentListPage({
  type,
  titleKey,
  headIcon,
  cardParts,
  extraColumns,
  hiddenColumns,
  columns: columnNames,
  recordHref,
  sources: givenSources,
  actions,
  primaryAction,
  view,
  listToolbar,
  cellOf,
}: DocumentListPageProps): ReactElement {
  const toolbarOptions: ListToolbarOptions | undefined = view ?? listToolbar;
  const { t, i18n } = useTranslation();
  const describe = useListData<{ data: DocumentTypeDescription }>(
    `documents/${encodeURIComponent(type)}`,
  );
  // Application change (docs/design/perf-server.md, "Đợt 4"): the person's table settings are read beside the type's
  // description, not after it. The table id is `documents.<key>` and a type's key is the one in the request path.
  const api = useApiClient();
  const settingsTableId = view?.tableId ?? `documents.${type}`;
  useEffect(() => {
    prefetchTableSettings(api, settingsTableId);
  }, [api, settingsTableId]);
  const description = useVisibleDescription(type, describe.data?.data);
  // The unit picker reads the document's unit, or the first unit field a catalog declares.
  const unitField = description?.fields.some((field) => field.name === 'unitId')
    ? 'unitId'
    : description?.fields.find((field) => field.ref === 'unit')?.name;
  const typeSources = useDocumentSources(type, unitField);
  const sources = useMemo(
    () => ({
      user: givenSources?.user ?? typeSources.user,
      unit: givenSources?.unit ?? typeSources.unit,
    }),
    [givenSources, typeSources],
  );

  const statusOptions = useMemo(
    () =>
      (description?.statuses ?? []).map((status) => ({
        value: status,
        label: t(`docs.statuses.${status}`),
      })),
    [description, t],
  );
  const viewFields = view?.filterFields;
  const commonFields = toolbarOptions?.common;
  const filterFields = useMemo<DataTableFilterField[]>(() => {
    if (!description) return [];
    const toField = (
      field: DescribedField,
      name: string,
      group?: string,
    ): DataTableFilterField => ({
      name,
      label: t(field.title),
      // A link or a choice filters as text unless the list's view gives it its choices.
      kind:
        field.type === 'catalog' || field.type === 'choice'
          ? 'string'
          : field.type,
      group,
      ...(name === 'status'
        ? {
            options: statusOptions,
            renderOption: (option) =>
              isStatus(option.value) ? (
                <StatusBadge status={option.value} size='sm'>
                  {option.label}
                </StatusBadge>
              ) : (
                option.label
              ),
          }
        : {}),
      ...(field.ref === 'user' ? { source: sources.user, me: true } : {}),
      ...(field.ref === 'unit'
        ? { source: sources.unit, hierarchy: true }
        : {}),
    });
    const built = [
      ...description.fields
        .filter((field) => field.filterable)
        .map((field) => toField(field, field.name)),
      ...description.lines.flatMap((line) =>
        line.fields
          .filter((field) => field.filterable)
          .map((field) =>
            toField(field, `${line.key}.${field.name}`, t(line.title)),
          ),
      ),
    ];
    const fields = viewFields ? viewFields(description, built) : built;
    const order = commonFields;
    if (!order?.length) return fields;
    return fields.map((field) => {
      const index = order.indexOf(field.name);
      return index < 0 ? field : { ...field, common: index + 1 };
    });
  }, [description, sources, statusOptions, t, viewFields, commonFields]);

  const filter = useTableFilterUrlState({
    fields: description ? filterFields : undefined,
  });
  // The list toolbar: the quick tab, the "Đã huỷ" chip and the saved filters, all on the URL beside the conditions.
  const hidesCancelled = toolbarOptions?.hideByDefault === 'cancelled';
  const hidesInactive = toolbarOptions?.hideByDefault === 'inactive';
  const toggleDeclarations = useMemo<readonly ToggleDeclaration[]>(
    () =>
      hidesCancelled
        ? [
            {
              key: 'cancelled',
              param: 'cancelled',
              label: t('listToolbar.toggles.cancelledLabel'),
              title: t('listToolbar.toggles.cancelledTitle'),
            },
          ]
        : hidesInactive
          ? [
              {
                key: 'inactive',
                param: 'inactive',
                label: t('listToolbar.toggles.inactiveLabel'),
                title: t('listToolbar.toggles.inactiveTitle'),
              },
            ]
          : [],
    [hidesCancelled, hidesInactive, t],
  );
  const bar = useToolbarUrlState({
    tabs: toolbarOptions?.quickTabs,
    toggles: toggleDeclarations,
    fields: description ? filterFields : undefined,
  });
  const cancelledOn = !hidesCancelled || bar.toggles[0]?.on === true;
  const cancelledHidden = hidesCancelled && !cancelledOn;
  const inactiveShown = !hidesInactive || bar.toggles[0]?.on === true;
  const inactiveHidden = hidesInactive && !inactiveShown;
  // A stable function: the cards are memoised by the context, which must not change on every render.
  const { setToggle } = bar;
  const showCancelled = useCallback(() => {
    const declaration = toggleDeclarations[0];
    if (declaration) setToggle(declaration, true);
  }, [setToggle, toggleDeclarations]);

  // The columns: the record's name, its status, the type's own fields, then who and when.
  const shown = useMemo(() => {
    if (!description) return [];
    const byName = new Map(
      description.fields.map((field) => [field.name, field]),
    );
    const names =
      columnNames ??
      (description.kind === 'catalog'
        ? ['code', 'active']
        : ['number', 'status']
      ).concat(
        description.fields
          .filter((field) => !field.common)
          .map((field) => field.name),
        ['ownerId', 'unitId', 'createdAt'],
      );
    return names.flatMap((name) => {
      const field = byName.get(name);
      return field ? [field] : [];
    });
  }, [description, columnNames]);
  const sortColumns = useMemo(() => shown.map((field) => field.name), [shown]);

  // The list's own query: a record's drawer opening over it neither renders it again nor changes what it reads
  // (drawer.md, "Hết khựng").
  const [params] = usePageSearchParams();
  const listSearch = usePageSearch();
  const navigate = usePageNavigate();
  // Before the description arrives no column is known, so the list's own default sort counts as a column: the early
  // first page (see `active` below) then asks exactly what the page will ask once the description is there.
  const defaultSortColumns = useMemo(
    () => (view?.defaultSorting ?? []).map((sort) => sort.id),
    [view?.defaultSorting],
  );
  const urlTable = readTableUrlState(params, {
    defaultPageSize: 20,
    pageSizeOptions: PAGE_SIZES,
    sortColumns: description ? sortColumns : defaultSortColumns,
    // No sort until the person picks one: the server then lists newest first, or ranks a search's best matches first.
    defaultSorting: view?.defaultSorting ?? [],
  });
  const { pageIndex, pageSize } = urlTable.paginationState;
  const converted = toServerConditions(
    [...tabConditions(bar.tab), ...filter.conditions],
    filterFields,
  );
  const server = view
    ? view.serverConditions(converted, inactiveShown)
    : converted;
  const listQuery = {
    filter: server.length ? JSON.stringify(server) : undefined,
    q: filter.q,
    // The server leaves cancelled documents out unless asked; a list that does not hide them asks for them.
    includeCancelled: cancelledOn ? 'true' : undefined,
    sort: urlTable.sortingState
      .map((sort) => `${sort.desc ? '-' : ''}${sort.id}`)
      .join(','),
    comments: view?.commentCounts ? 'true' : undefined,
  };
  const listBase = `documents/${encodeURIComponent(type)}/records`;
  const offset = pageIndex * pageSize;
  // The server counts on the first page; a later page asks only when no total is kept for this query
  // (perf-database.md 1a), such as a link opened on page 3 or a filter changed on a later page.
  const count = useKeptCount(
    buildListPath(listBase, listQuery),
    String(offset),
  );
  const requestPath = buildListPath(listBase, {
    ...listQuery,
    limit: pageSize,
    offset,
    count: offset > 0 && count.ask ? 'true' : undefined,
  });
  const records = useListData<{ data: RecordsPage }>(requestPath, {
    keepPreviousData: true,
    // Application change (docs/design/perf-server.md, "Đợt 4"): a list opened with nothing in its address (no search,
    // sort, filter or page) asks for its first page beside the type's description, as it would after it; the
    // description is only needed to read those parts of the address. An address with parts waits as before.
    active: description !== undefined || params.size === 0,
    // A confirmed write anywhere to a record of this type reads the page again.
    scopes: [`documents/${type}`],
  });
  const current = records.path === requestPath;
  const page = records.data?.data;
  const rows = page?.items ?? [];
  // The kept total, checked against this page: records added or deleted since it was counted ask for a recount.
  const shownCount = useShownCount(
    count,
    current && page && !records.error
      ? {
          before: offset,
          rows: page.items.length,
          hasMore: page.hasMore,
          counted:
            page.total !== undefined
              ? { total: page.total, capped: page.totalCapped === true }
              : undefined,
        }
      : undefined,
  );
  // The record page's ‹ › walk this page of the list, in its filter and order (record-page.md, header).
  useEffect(() => {
    if (current && page)
      rememberSequence(
        type,
        page.items.map((row) => row.id),
      );
  }, [current, page, type]);
  const table = useTableUrlState({
    defaultPageSize: 20,
    pageSizeOptions: PAGE_SIZES,
    sortColumns,
    defaultSorting: view?.defaultSorting ?? [],
    active: description !== undefined,
    revision: records.revision,
    // A page past the end, such as after the filter narrowed the list, moves back to the last one. A capped count
    // knows no end: the pages past it are reached by "next" alone.
    rowCount:
      current && !records.loading && !records.error && !shownCount?.capped
        ? shownCount?.total
        : undefined,
  });

  const refs = page?.refs;
  const onRefs = view?.onRefs;
  // The names the page came with: the cells show them, and a chosen person or unit keeps its name in the filter.
  useEffect(() => {
    if (!refs) return;
    const entries = (names: Readonly<Record<string, string>>) =>
      Object.entries(names).map(([value, label]) => ({ value, label }));
    rememberChoices(sources.user, entries(refs.users));
    rememberChoices(sources.unit, entries(refs.units));
    onRefs?.(refs);
  }, [refs, sources, onRefs]);

  const lookups = useMemo(
    () => ({
      user: {
        name: 'user',
        label: '',
        kind: 'string',
        source: sources.user,
      } satisfies DataTableFilterField,
      unit: {
        name: 'unit',
        label: '',
        kind: 'string',
        source: sources.unit,
      } satisfies DataTableFilterField,
    }),
    [sources],
  );
  const userLabel = useChoiceLabel(lookups.user);
  const unitLabel = useChoiceLabel(lookups.unit);
  const language = i18n.language;
  const formats = useMemo(
    () => ({
      date: new Intl.DateTimeFormat(language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
      dateTime: new Intl.DateTimeFormat(language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      number: new Intl.NumberFormat(language, { maximumFractionDigits: 6 }),
    }),
    [language],
  );

  const { conditions, q, setConditions } = filter;
  // "Clear search and filters" goes back to what the page opened with: the tab, the toggles, the conditions and the
  // search, in one history entry.
  const resetToolbar = bar.savedViews.reset;
  const clearFilters = filter.clear;
  const clear = useCallback(() => {
    resetToolbar();
    clearFilters();
  }, [resetToolbar, clearFilters]);
  const pageItems = page?.items;
  const pageIds = useMemo(
    () => pageItems?.map((record) => record.id) ?? [],
    [pageItems],
  );
  const context = useMemo<DocumentListContext | undefined>(
    () =>
      description
        ? {
            description,
            refs,
            commentCounts: page?.commentCounts,
            pageIds,
            search: listSearch,
            q,
            conditions,
            clear,
            setConditions,
            cancelledHidden,
            inactiveHidden,
            showCancelled,
          }
        : undefined,
    [
      description,
      refs,
      page?.commentCounts,
      pageIds,
      listSearch,
      q,
      conditions,
      clear,
      setConditions,
      cancelledHidden,
      inactiveHidden,
      showCancelled,
    ],
  );
  const genericColumns = useMemo<ColumnDef<DocumentRecord>[]>(() => {
    const show = (field: DescribedField, record: DocumentRecord): ReactNode => {
      const value = record[field.name];
      if (value === null || value === undefined || value === '') return null;
      const own = cellOf?.[field.name];
      if (own) return own(record);
      if (field.name === 'status' && isStatus(value))
        return (
          <StatusBadge status={value}>
            {t(`docs.statuses.${value}`)}
          </StatusBadge>
        );
      if (field.ref === 'user')
        return refs?.users[asText(value)] ?? userLabel(asText(value));
      if (field.ref === 'unit')
        return refs?.units[asText(value)] ?? unitLabel(asText(value));
      switch (field.type) {
        case 'catalog': {
          // The record's own name, never its id; an account reads "112 Tiền gửi".
          const found = field.catalog
            ? refs?.catalogs?.[field.catalog]?.[asText(value)]
            : undefined;
          const label = found
            ? [found.number, found.name].filter(Boolean).join(' ')
            : '';
          return (
            <span className='block max-w-72 min-w-0 wrap-anywhere whitespace-normal'>
              {label || (found ? found.code : '')}
            </span>
          );
        }
        case 'boolean':
          return t(value ? 'dataTable.filter.yes' : 'dataTable.filter.no');
        case 'date': {
          const [y, m, d] = asText(value).slice(0, 10).split('-').map(Number);
          return (
            <span className='tabular-nums'>
              {formats.date.format(new Date(y, m - 1, d))}
            </span>
          );
        }
        case 'datetime':
          return (
            <span className='whitespace-nowrap tabular-nums'>
              {formats.dateTime.format(new Date(asText(value)))}
            </span>
          );
        case 'integer':
        case 'decimal':
          return (
            <span className='tabular-nums'>
              {Number.isFinite(Number(value))
                ? formats.number.format(Number(value))
                : asText(value)}
            </span>
          );
        case 'choice': {
          // The option's own title, not its stored key ("Phiếu đầu kỳ", not "openingEntry").
          const option = field.options?.find((item) => item.value === value);
          return (
            <span className='block max-w-72 min-w-0 wrap-anywhere whitespace-normal'>
              {option ? t(option.title) : asText(value)}
            </span>
          );
        }
        default:
          return (
            // A free text wraps whole like a name (rule 22: a cut text in a table cell is a defect, tooltip or not).
            <span className='block max-w-72 min-w-0 wrap-anywhere whitespace-normal'>
              {asText(value)}
            </span>
          );
      }
    };
    /** What a column needs to show its longest value whole: a number or a date is never cut with an ellipsis. */
    const fit = (
      field: DescribedField,
    ): { fitWidth: number; minWidth: number; wrap?: boolean } =>
      field.name === 'number'
        ? { fitWidth: 150, minWidth: 140 }
        : // TS0: an equipment name ("Máy cắt CNC (mặt hàng)") takes one line in the equipment list.
          field.name === 'assetName'
          ? { fitWidth: 240, minWidth: 200 }
          : field.name === 'asset'
            ? { fitWidth: 150, minWidth: 140 }
            : field.name === 'status'
              ? { fitWidth: 130, minWidth: 120 }
              : field.type === 'decimal' || field.type === 'integer'
                ? { fitWidth: 140, minWidth: 124 }
                : field.type === 'date'
                  ? { fitWidth: 120, minWidth: 108 }
                  : // A date and time ("06/12/2026 14:30") is 112px of text at 12px, with the cell's padding 134px.
                    field.type === 'datetime'
                    ? { fitWidth: 140, minWidth: 134 }
                    : // Text columns (the type, a name, a description) take the spare width first and may wrap; a code or a
                      // figure is only as wide as its longest value (owner 2026-12-06, "chia bề rộng cột").
                      field.type === 'choice'
                      ? { fitWidth: 170, minWidth: 130, wrap: true }
                      : { fitWidth: 150, minWidth: 110, wrap: true };
    const own: ColumnDef<DocumentRecord>[] = shown.map((field, index) => ({
      id: field.name,
      accessorFn: (record) => record[field.name],
      header: t(field.title),
      enableHiding: index !== 0,
      meta: {
        label: t(field.title),
        align:
          field.type === 'integer' || field.type === 'decimal'
            ? 'end'
            : undefined,
        ...(() => {
          const base = fit(field);
          // A heading is one line (rule 30: every head cell starts on one line): the column is at least as wide as its
          // heading, about 7px a character at 12px plus the padding and the sort mark.
          // The last column shares its head with the column settings button.
          const heading = Math.ceil(
            t(field.title).length * 7 +
              44 +
              (index === shown.length - 1 ? 36 : 0),
          );
          return {
            ...base,
            minWidth: Math.max(base.minWidth, heading),
            fitWidth: Math.max(base.fitWidth, heading),
          };
        })(),
        // The columns after the fourth leave, last first, while the place is too narrow, so a list of a dozen fields
        // (the journal entries) does not scroll sideways with its last column cut at the edge. The number, status
        // and the next two stay (owner's review 2026-11-28).
        autoHide: index >= 4 ? index : undefined,
        defaultHidden: hiddenColumns?.includes(field.name),
      },
      cell: ({ row }) =>
        index === 0 && recordHref ? (
          <RecordLink
            to={{ pathname: recordHref(row.original), search: listSearch }}
          >
            {show(field, row.original)}
          </RecordLink>
        ) : (
          show(field, row.original)
        ),
    }));
    const extra: ColumnDef<DocumentRecord>[] = (extraColumns ?? []).map(
      (column) => ({
        id: column.id,
        header: column.title,
        enableSorting: false,
        meta: {
          label: column.title,
          fitWidth: 260,
          minWidth: 180,
          wrap: true,
        },
        cell: ({ row }) => column.cell(row.original, pageIds),
      }),
    );
    return [...own.slice(0, 1), ...extra, ...own.slice(1)];
  }, [
    extraColumns,
    hiddenColumns,
    pageIds,
    shown,
    t,
    recordHref,
    userLabel,
    unitLabel,
    refs,
    formats,
    listSearch,
    cellOf,
  ]);
  const viewColumns = view?.columns;
  const ownColumns = useMemo(
    () => (viewColumns && context ? viewColumns(context) : undefined),
    [viewColumns, context],
  );
  // A screen's own money column goes with its field: whoever is not given the figure gets no empty column,
  // neither in the table nor in Column settings.
  const columns = useMemo(
    () =>
      ownColumns?.filter(
        (column) =>
          !column.id ||
          !MONEY_COLUMNS.has(column.id) ||
          description?.fields.some((field) => field.name === column.id),
      ) ?? genericColumns,
    [ownColumns, genericColumns, description],
  );
  /** A field of a generic card in the words of the table: a choice by its title, a date and a number in the language's way. */
  const cardText = (field: DescribedField, value: unknown): string => {
    // A link shows the record's own name, never its id (an account reads "112 Tiền gửi").
    if (field.type === 'catalog' && field.catalog) {
      const found = refs?.catalogs?.[field.catalog]?.[asText(value)];
      if (found) return [found.number, found.name].filter(Boolean).join(' ');
    }
    if (field.type === 'choice') {
      const option = field.options?.find((item) => item.value === value);
      if (option) return t(option.title);
    }
    if (field.type === 'datetime' && !Number.isNaN(Date.parse(asText(value))))
      return formats.dateTime.format(new Date(asText(value)));
    if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}/u.test(asText(value))) {
      const [y, m, d] = asText(value).slice(0, 10).split('-').map(Number);
      return formats.date.format(new Date(y, m - 1, d));
    }
    if (
      (field.type === 'decimal' || field.type === 'integer') &&
      Number.isFinite(Number(value))
    )
      return formats.number.format(Number(value));
    return asText(value);
  };
  // A card reads the page's names and the list's query, not its filters: those alone keep the cards.
  const viewCard = view?.renderCard;
  const ownCard = useMemo(
    () =>
      viewCard && description
        ? viewCard({
            description,
            refs,
            commentCounts: page?.commentCounts,
            pageIds,
            search: listSearch,
            q: '',
            conditions: [],
            clear,
            setConditions,
            cancelledHidden,
            inactiveHidden,
            showCancelled,
          })
        : undefined,
    [
      viewCard,
      description,
      refs,
      page?.commentCounts,
      pageIds,
      listSearch,
      clear,
      setConditions,
      cancelledHidden,
      inactiveHidden,
      showCancelled,
    ],
  );

  const listState = resolveListState(
    {
      data: current ? records.data : undefined,
      error: table.error ?? records.error,
      isPending: records.loading && !current,
    },
    current ? rows.length : 0,
    filter.filtered || bar.narrowed,
  );

  const searchable = description
    ? [...description.fields.filter((field) => field.searchable)].map((field) =>
        t(field.title),
      )
    : [];
  // A list with the list toolbar says what it is filtered by and offers the way back (docs/design/accounting-ui.md,
  // "Trạng thái của danh sách"): drop the last condition, show the cancelled documents when only they match, or go
  // back to the default.
  const lastCondition = filter.conditions[filter.conditions.length - 1];
  const lastLabel = lastCondition
    ? filterFields.find((field) => field.name === lastCondition.field)?.label
    : undefined;
  const noMatch = (
    <EmptyState
      variant='filtered'
      icon={FunnelXIcon}
      tone='slate'
      description={
        filter.q
          ? t('dataTable.noMatch.search', { q: filter.q })
          : t('dataTable.noMatch.filters')
      }
      onClearFilters={clear}
      actions={
        <>
          {filter.q && (cancelledHidden || inactiveHidden) ? (
            <Button
              type='button'
              variant='secondary'
              className='pointer-coarse:min-h-11'
              onClick={showCancelled}
            >
              {t(
                inactiveHidden
                  ? 'listToolbar.noMatch.showInactive'
                  : 'listToolbar.noMatch.showCancelled',
              )}
            </Button>
          ) : null}
          {lastCondition && lastLabel ? (
            <Button
              type='button'
              variant='secondary'
              className='pointer-coarse:min-h-11'
              onClick={() => setConditions(filter.conditions.slice(0, -1))}
            >
              {t('listToolbar.noMatch.dropCondition', { field: lastLabel })}
            </Button>
          ) : null}
          <Button
            type='button'
            variant='ghost'
            className='pointer-coarse:min-h-11'
            onClick={clear}
          >
            {t('listToolbar.noMatch.reset')}
          </Button>
        </>
      }
    />
  );
  const noResults = filter.q
    ? filter.conditions.length
      ? t('dataTable.noMatch.both', { q: filter.q })
      : t('dataTable.noMatch.search', { q: filter.q })
    : t('dataTable.noMatch.filters');
  const title = description ? t(titleKey ?? description.title) : '';
  // Phase 6l: the command palette offers "Tìm '…' trong <title>" while this list is on screen and has a search box.
  useRegisterListSearch(
    description && searchable.length
      ? { title, search: filter.setSearch }
      : undefined,
  );
  const describeState = resolveListState(
    { data: undefined, error: describe.error, isPending: false },
    0,
  );
  const [nameField, statusField, ...rest] = shown;
  // A phone card says the state at the right of its first line, wherever the field stands among the columns.
  // An equipment card's state is its own field and says more than the paper's.
  const stateName = ['assetStatus', 'status'].find((name) =>
    shown.slice(1).some((field) => field.name === name),
  );

  // Phase 12 (.agents/rules/import-export.md): "Xuất Excel" on the toolbar, and the picked rows through the bulk bar.
  const excel = useExcelExport();
  // "In" on the picked rows (.agents/rules/print.md): one PDF of up to 100 records, made in the background.
  const printing = usePrint();
  // Rows are picked for something: with no print template of this kind there is nothing to print them with.
  const printTemplates = usePrintTemplates(
    { kind: 'document', key: type },
    printing.can && description?.kind === 'document',
  );
  const printsRows =
    printing.can &&
    description?.kind === 'document' &&
    Boolean(printTemplates.data?.length);
  const excelType = useExcelTypes().data?.find((item) => item.key === type);
  const titles = useMemo(
    () => (description ? importFieldTitles(description, t) : {}),
    [description, t],
  );
  // What the list shows, an export holds too: cancelled documents stay out while the chip is off.
  const exported = cancelledHidden
    ? [...server, { field: 'status', op: 'ne' as const, value: 'cancelled' }]
    : server;
  const exportQuery = (visible: readonly string[]) => ({
    ...(exported.length ? { filter: exported } : {}),
    ...(filter.q ? { q: filter.q } : {}),
    sort: urlTable.sortingState.map(
      (sort) => `${sort.desc ? '-' : ''}${sort.id}`,
    ),
    offset: pageIndex * pageSize,
    limit: pageSize,
    columns: visible.map((field) => ({ field, title: titles[field] ?? field })),
    titles,
  });

  // A click anywhere on a row opens its record's drawer (drawer.md item 4); Ctrl or Cmd + click and a middle click open
  // the record's address in a new tab instead. The table reports the row, not the click, so the click is kept here.
  const lastClickRef = useRef<MouseEvent | null>(null);
  const openInNewTab = (event: MouseEvent): boolean => {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        'a, button, input, label, [role="checkbox"], [role="menuitem"]',
      )
    )
      return false;
    const link = target
      .closest('tr')
      ?.querySelector<HTMLAnchorElement>('a[data-slot="record-link"]');
    if (!link) return false;
    window.open(link.href, '_blank', 'noopener');
    return true;
  };

  return (
    <PageContainer>
      {description ? (
        view ? (
          view.header
        ) : (
          <PageHeader
            {...headIcon}
            title={title}
            actions={actions}
            primaryAction={primaryAction}
            compact={Boolean(toolbarOptions?.quickTabs)}
          />
        )
      ) : null}
      {!description && !describe.error ? (
        <Loading label={t('listFeedback.loading')} className='min-h-24' />
      ) : null}
      {describe.error ? (
        <div className='flex flex-col items-start gap-2'>
          <ListFeedback state={describeState} />
          <ListFeedbackActions
            state={describeState}
            onRetry={describe.reload}
            busy={describe.loading}
          />
        </div>
      ) : null}
      {description ? (
        <div
          className='contents'
          onClickCapture={(event) => {
            lastClickRef.current = event;
          }}
          onAuxClick={(event) => {
            if (event.button === 1 && recordHref) openInNewTab(event);
          }}
        >
          <DataTable<DocumentRecord>
            onRowClick={
              recordHref
                ? (row) => {
                    const event = lastClickRef.current;
                    lastClickRef.current = null;
                    if (event) {
                      const target = event.target as HTMLElement;
                      // The number's own link, a checkbox or the row's menu do their own work.
                      if (
                        target.closest(
                          'a, button, input, label, [role="checkbox"], [role="menuitem"]',
                        )
                      )
                        return;
                      if (event.ctrlKey || event.metaKey) {
                        openInNewTab(event);
                        return;
                      }
                    }
                    void navigate({
                      pathname: recordHref(row.original),
                      search: listSearch,
                    });
                  }
                : undefined
            }
            tableId={view?.tableId ?? `documents.${description.key}`}
            columns={columns}
            data={current || rows.length ? rows : []}
            getRowId={(record) => record.id}
            manualPagination
            numberedPages
            manualSorting
            rowCount={current ? (shownCount?.total ?? 0) : undefined}
            pageBounds={
              current && page
                ? {
                    hasPrevious: pageIndex > 0,
                    hasNext: page.hasMore,
                    countCapped: shownCount?.capped ?? true,
                  }
                : undefined
            }
            paginationState={table.paginationState}
            onPaginationChange={table.onPaginationChange}
            sortingState={table.sortingState}
            onSortingChange={table.onSortingChange}
            sortableColumns={table.sortableColumns}
            pageSizeOptions={table.pageSizeOptions}
            loading={records.loading}
            loadingIdentity={requestPath}
            listState={listState}
            onRetry={records.reload}
            search={
              searchable.length ? (
                <DataTableSearch
                  value={filter.q}
                  onSearch={filter.setSearch}
                  label={t('documents.list.search', { title })}
                  placeholder={
                    view?.searchPlaceholder ??
                    t('documents.list.searchBy', {
                      fields: searchHint(
                        searchable,
                        t('documents.list.searchBy', { fields: '' }).length,
                      ),
                    })
                  }
                />
              ) : undefined
            }
            conditions={{
              fields: filterFields,
              value: filter.conditions,
              onChange: filter.setConditions,
              mainGroup: t(
                description.kind === 'catalog'
                  ? 'documents.list.catalogFields'
                  : 'documents.list.documentFields',
              ),
              suggestions: toolbarOptions?.suggestions,
            }}
            quickTabs={bar.quickTabs}
            toggles={bar.toggles}
            savedViews={toolbarOptions?.savedViews ? bar.savedViews : undefined}
            emptyState={context ? view?.emptyState(context) : undefined}
            noResultsState={
              context
                ? toolbarOptions?.quickTabs || hidesCancelled || hidesInactive
                  ? noMatch
                  : view?.noResultsState(context)
                : undefined
            }
            noResults={noResults}
            noResultsAction={
              <Button variant='outline' onClick={filter.clear}>
                {t('dataTable.clearSearchAndFilters')}
              </Button>
            }
            getColumnLabel={(column) => {
              const field = shown.find((item) => item.name === column.id);
              return field ? t(field.title) : column.id;
            }}
            moreMenu={
              excelType?.export
                ? (instance) => (
                    <ExcelExportMenu
                      asItems
                      type={type}
                      typeTitle={title}
                      query={exportQuery(
                        instance
                          .getVisibleLeafColumns()
                          .map((column) => column.id)
                          .filter((id) => id in titles),
                      )}
                      pageRows={current ? rows.length : 0}
                      totalRows={shownCount?.total}
                      canImport={excelType.import}
                      start={excel.start}
                    />
                  )
                : undefined
            }
            selectOnDemand={view?.selectOnDemand}
            viewSwitch={view?.viewSwitch}
            toolbar={
              view?.toolbar || excelType?.export
                ? (instance) => (
                    <>
                      {view?.toolbar && context
                        ? view.toolbar(instance, context)
                        : null}
                      {excelType?.export ? (
                        <ExcelExportMenu
                          type={type}
                          typeTitle={title}
                          query={exportQuery(
                            instance
                              .getVisibleLeafColumns()
                              .map((column) => column.id)
                              .filter((id) => id in titles),
                          )}
                          pageRows={current ? rows.length : 0}
                          totalRows={shownCount?.total}
                          canImport={excelType.import}
                          start={excel.start}
                        />
                      ) : null}
                    </>
                  )
                : undefined
            }
            bulkActions={
              view?.bulkActions?.length || excelType?.export || printsRows
                ? () => [
                    ...(view?.bulkActions ?? []),
                    ...(excelType?.export
                      ? [
                          {
                            key: 'excel',
                            label: t('excel.export.selected'),
                            icon: FileSpreadsheetIcon,
                            onSelect: (
                              picked: readonly { original: DocumentRecord }[],
                            ) =>
                              excel.start(
                                `excel/types/${encodeURIComponent(type)}/exports`,
                                {
                                  mode: 'rows',
                                  ids: picked.map((row) => row.original.id),
                                  columns: shown.map((field) => ({
                                    field: field.name,
                                    title: titles[field.name] ?? field.name,
                                  })),
                                  titles,
                                  typeTitle: title,
                                  locale: i18n.language,
                                },
                                t('excel.export.selectedLabel', {
                                  title,
                                  count: picked.length,
                                }),
                              ),
                          },
                        ]
                      : []),
                    ...(printsRows
                      ? [
                          {
                            key: 'print',
                            label: t('print.button'),
                            icon: PrinterIcon,
                            onSelect: (
                              picked: readonly { original: DocumentRecord }[],
                            ) =>
                              printing.start(
                                {
                                  kind: 'document',
                                  type,
                                  ids: picked
                                    .slice(0, 100)
                                    .map((row) => row.original.id),
                                  fileName: type,
                                },
                                picked.length === 1
                                  ? documentNumber(
                                      picked[0].original.number,
                                      type,
                                    )
                                  : t('print.dialog.records', {
                                      count: Math.min(picked.length, 100),
                                    }),
                              ),
                          },
                        ]
                      : []),
                  ]
                : undefined
            }
            renderCard={
              ownCard ??
              ((row) => (
                <div className='flex flex-col gap-1 rounded-lg border border-border bg-card p-3 text-sm'>
                  <span className='flex items-start justify-between gap-2'>
                    <span className='font-medium'>
                      {cardParts?.title ? (
                        <RecordLink to={recordHref?.(row.original) ?? ''}>
                          {cardParts.title(row.original)}
                        </RecordLink>
                      ) : nameField && recordHref ? (
                        <RecordLink to={recordHref(row.original)}>
                          {asText(row.original[nameField.name])}
                        </RecordLink>
                      ) : nameField ? (
                        asText(row.original[nameField.name])
                      ) : null}
                    </span>
                    {stateName ? (
                      <span className='shrink-0'>
                        {cellOf?.[stateName]?.(row.original) ??
                          (isStatus(row.original.status) ? (
                            <StatusBadge status={row.original.status} size='sm'>
                              {t(`docs.statuses.${row.original.status}`)}
                            </StatusBadge>
                          ) : null)}
                      </span>
                    ) : null}
                  </span>
                  {cardParts ? (
                    cardParts.body(row.original, { refs, pageIds })
                  ) : (
                    <>
                      {[statusField, ...rest]
                        .filter(
                          (field) =>
                            field && field.name !== stateName && !field.common,
                        )
                        .slice(0, 2)
                        .map((field) =>
                          !field ||
                          row.original[field.name] === null ||
                          row.original[field.name] === undefined ? null : (
                            <span key={field.name} className='truncate'>
                              {cellOf?.[field.name]?.(row.original) ??
                                cardText(field, row.original[field.name])}
                            </span>
                          ),
                        )}
                      {typeof row.original.createdAt === 'string' ? (
                        <span className='text-xs text-muted-foreground tabular-nums'>
                          {formats.dateTime.format(
                            new Date(row.original.createdAt),
                          )}
                        </span>
                      ) : null}
                    </>
                  )}
                </div>
              ))
            }
          />
          {view?.footnote && current ? (
            <p
              data-slot='list-footnote'
              className='text-13 text-muted-foreground'
            >
              {view.footnote({ shown: rows.length, total: shownCount?.total })}
            </p>
          ) : null}
        </div>
      ) : null}
      {excel.dialog}
      {printing.dialog}
      <Outlet />
    </PageContainer>
  );
}
