import {
  copyText,
  useApiClient,
  usePageBreadcrumb,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import {
  ConfirmDialog,
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Copy,
  FileText,
  Link2,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
  XCircle,
  type LucideIcon,
  UserRoundPen,
} from 'lucide-react';
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { ApprovalDecisionBar } from '#components/approval/decision-bar';
import { lineMarks } from '#components/approval/line-marks';
import {
  hasRoad,
  levelWaiting,
  useDocumentRoad,
} from '#components/approval/road-model';
import { LineMarksContext } from '#components/document-form/line-marks';
import {
  ReturnedBanner,
  RoadStrip,
  RoadTab,
} from '#components/approval/road-view';
import { taskPath, type TaskDetail } from '#components/approval/model';
import {
  ApprovalSubmitActions,
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { DecideRefusedStrip } from '#components/approval/decide-refused-strip';
import { RefusedStrip } from '#components/document-form/doc-errors';
import {
  claimRefused,
  dropRefused,
  setSendRefused,
} from '#components/approval/send-refused';
import { documentTypeTone } from '#components/command-palette-model';
import { useDrawerHeadControls } from '#components/drawer-head';
import { HeadTile } from '#components/head-tile';
import { ViewSlotsContext } from '#components/short-form/view-slots';
import { IconTile } from '#components/icon-tile';
import { RecordTabStrip } from '#components/record-frame/tab-strip';
import {
  RecordPeopleContext,
  OnRecordPageContext,
  RecordSlotsContext,
  RecordSummaryContext,
  type RecordSlotNodes,
} from '#components/record-frame/slots-context';
import { useLedgerCount } from '#components/accounting-document/ledger';
import { useFeatureOff } from '#lib/features';
import { documentNumber } from '#components/print/model';
import { usePrint } from '#components/print/use-print';
import { StatusBadge } from '#components/status-badge';
import { WaitingForContext } from '#components/status-waiting';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Skeleton } from '#components/ui/skeleton';
import { recordPreview } from '#components/record-preview';
import { Tabs, TabsContent } from '#components/ui/tabs';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange, useDataChange } from '#hooks/use-data-changes';
import { useOneRun } from '#hooks/use-one-run';
import { useKeepDrawer } from '../../routing/kept-drawers.js';
import { useAfterPaint } from '#hooks/use-after-paint';
import { PaperRowsContext } from '../../pages/stock/catalog-rows.js';
import { useMeasureAfterLayout } from '#hooks/use-measure-after-layout';
import { markRecordGone, useListData } from '#hooks/use-list-data';
import { showRecord, shownMark } from '#lib/content-mark';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
  useSubmissions,
} from '#hooks/use-submissions';
import { useIsMobile } from '#hooks/use-mobile';
import { resolveDocumentLinks } from '#lib/document-links';
import { useGoOrigin, useReturnOrigin } from '#lib/return-origin';

import { refusalData } from '#lib/refusal-metadata';
import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { usePageLeave } from '../../routing/route-leave-boundary.js';
import { CreateWords } from '../../project/dtvina/order/create-words.js';
import { useRecordParts } from '../../project/dtvina/order/use-order-parts.js';
import { routeKey } from '../../routing/route-navigation.js';
import { RefusalWords } from './refusal-words.js';
import { useLinkTo } from './use-link-to.js';
import { useLatest } from '#hooks/use-latest';
import {
  RecordPageContext,
  type RecordBlock,
  type RecordPageContextValue,
  type RecordQuickAction,
  type RecordSummaryItem,
} from './context.js';
import {
  bundlePath,
  fieldErrorsOf,
  isEditable,
  FINISHED_STATUSES,
  isStatus,
  neighboursOf,
  recordPath,
  resolveTab,
  tabsWithErrors,
  type ActivityPage,
  type RecordActivity,
  type RecordComment,
  type RecordPageBundle,
} from './model.js';
import { RecordLogTab } from './record-activity.js';
import { RecordPeopleGroup } from './record-people.js';
import { OwnerPopover } from '#components/owner-transfer/owner-popover';
import { recordCode, recordName } from './record-label.js';
import { RecordComments } from './record-comments.js';
import { RecordSideColumn, RecordSummaryFold } from './record-side.js';
import { DocBar } from '#components/document-form/doc-bar';
import {
  DraftFootContext,
  useFootPress,
} from '#components/document-form/draft-foot';
import { sideHasContent } from './side-content.js';
import { StatusPath } from './status-path.js';
import { SummaryLine } from './summary-line.js';
import { SubmissionQueueBanner } from '#components/submission-queue/banner';
import { unlockActionOf } from '#components/submission-queue/lock';
import { showQueuedToast } from '#components/submission-queue/toast';
import { useFeedFirstPage, type FeedFirstPage } from './use-paged-feed.js';

/** The types of Kho and Tài sản whose short screens write the status as a plain label. */
const PLAIN_STATUS = new Set([
  'stockEntry',
  'stockReconciliation',
  'asset',
  'assetMovement',
]);

/** The value of the Nhật ký tab every record page ends with (`detailTab=log`). */
export const LOG_TAB = 'log';
const ROAD_TAB = 'road';

/** "Quy trình" is the second tab of a record, after the one that holds the lines (mockup dv-q3). */
const withRoad = (tabs: RecordTab[], road: RecordTab | null): RecordTab[] =>
  road ? [...tabs.slice(0, 1), road, ...tabs.slice(1)] : tabs;
/** The value of the tabs every record page adds before the log (`detailTab=files`, `detailTab=comments`). */
export const COMMENTS_TAB = 'comments';

/** What a tab's drawing can see of the page: while these are the same, its last drawing still holds. */
const SEEN_BY_TABS = [
  'bundle',
  'title',
  'editable',
  'errors',
  'saving',
  'refreshKey',
  'blocks',
  'reload',
  'linkTo',
  'fieldLabel',
  'save',
] as const;

/**
 * A tab's content, drawn again only when its function or what it sees of the page changes. The page holds state of its
 * own (the width it measured, how many foot bars there are), and each change drew a whole form again: about 100 ms
 * each on a draft invoice (.agents/rules/performance.md).
 */
const TabBody = memo(
  function TabBody({
    render,
    page,
  }: {
    readonly render: (page: RecordPageContextValue) => ReactNode;
    readonly deps?: readonly unknown[];
    readonly page: RecordPageContextValue;
  }): ReactNode {
    return render(page);
  },
  (before, after) =>
    (before.deps && after.deps
      ? before.deps.length === after.deps.length &&
        before.deps.every((dep, at) => Object.is(dep, after.deps?.[at]))
      : before.render === after.render) &&
    SEEN_BY_TABS.every((key) => Object.is(before.page[key], after.page[key])),
);

const KeptRoadTab = memo(RoadTab);

/**
 * The log and the comments read nothing of the form: typing in it draws neither again. The first page they are given is
 * a new object on every draw of the page, the answer in it is not.
 */
function sameFeedTab<
  P extends {
    readonly first: {
      readonly data?: unknown;
      readonly loading: boolean;
      readonly error?: unknown;
    };
  },
>(before: Readonly<P>, after: Readonly<P>): boolean {
  const names = Object.keys(after) as (keyof P)[];
  return names.every((name) =>
    name === 'first'
      ? before.first.data === after.first.data &&
        before.first.loading === after.first.loading &&
        before.first.error === after.first.error
      : Object.is(before[name], after[name]),
  );
}

const KeptLogTab = memo(RecordLogTab, sameFeedTab);
const KeptComments = memo(RecordComments, sameFeedTab);

/** The page width from which the side column stands beside the content (64rem, as every record frame: rule 34 of record-layout.md; it was 48rem, which left a 560px body beside the column in a 1024 drawer). */
const WIDE_PX = 1024;

/** One tab of a record page. */
export interface RecordTab {
  readonly value: string;
  readonly label: string;
  /** The tab's number ("Dòng hàng 2"); 0 mutes the tab, undefined draws none (record-layout.md rule 5). */
  readonly count?: number;
  /** The fields the tab holds, so a failed save marks the tab of each field (`<line>` covers its line fields). */
  readonly fields?: readonly string[];
  /** A tab with nothing to show is left out (record-page.md, "Hàng tab"). */
  readonly hidden?: boolean;
  readonly content: ReactNode | ((page: RecordPageContextValue) => ReactNode);
  /**
   * Everything `content` takes from the screen that declares the tab. With it, the tab is drawn again only when one of
   * these (or what it sees of the page) changes, not each time that screen draws: a form is then drawn once
   * (.agents/rules/performance.md, "A form is drawn once"). A value left out of the list stays old on screen.
   */
  readonly deps?: readonly unknown[];
}

/** An entry of the "…" menu, added by the type before Xoá. */
export interface RecordMenuItem {
  readonly key: string;
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  /** A muted line under the label; with `disabled`, the reason (application change for the warehouse's menu, docs/design/kho-ui.md). */
  readonly description?: string;
  /** A line above the entry, so the menu reads in groups (Nhân bản and the link; the type's own; Xoá). */
  readonly separatorBefore?: boolean;
}

/** A next step of the record as a button of the head (`stateSteps`). */
export interface RecordStep {
  readonly key: string;
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  readonly title?: string;
  /** A way out of the screen, not its next step: an outline even as the last button. */
  readonly quiet?: boolean;
}

/** A type that can be made next from this record ("Tạo ▾"). */
export interface RecordCreateItem {
  readonly key: string;
  readonly label: string;
  /** A link to the page that makes the document. */
  readonly to?: string;
  /** Or an action: a dialog that opens over the record (`#lib/create-menu`, `dialog`). */
  readonly onSelect?: () => void;
  /** What the entry is for, under its name (`client/project/dtvina/order/`). */
  readonly hint?: string;
}

export interface RecordPageProps {
  /**
   * `document` draws the page as an accounting document (docs/design/accounting-ui.md, "Làm lại 2"): no side column
   * and no "Tóm tắt" fold, because the tab's own `DocumentFrame` (`#components/document-form`) holds the totals, in its
   * right column from 64rem of pane and under the lines below; the body has no padding of its own, since the frame pads
   * itself; the files and the comments close the page. Default `record`: the page as every other record has it.
   */
  readonly frame?: 'record' | 'document';
  /**
   * The page owns the property column and the places around the tabs (`#components/record-frame/slots`): the required
   * fields or the facts line above the tabs, the summary groups, the line-details panel, the rest of the column and the
   * bar under both columns. The tab's component draws its parts with `RecordSlot`. From 64rem the column stands beside
   * the body and scrolls on its own; narrower the summary stands above the tabs and the rest under the body (rule 34).
   * Needs `frame='document'`.
   */
  readonly propertyColumn?: boolean;
  /**
   * The accounting document type whose "Bút toán" tab (`value: 'ledger'`) says its number of entries (rule 5). The page reads it
   * when the screen opens, not when the tab is pressed. `draftHasPreview={false}`: a draft has none to count (the closing voucher).
   */
  readonly ledgerType?: string;
  readonly draftHasPreview?: boolean;
  /** What the line above the code calls the record when this door names it otherwise than its type (a translation key). */
  readonly typeLabel?:
    string | ((bundle: RecordPageBundle) => string | undefined);
  /** One muted line under the code that says what the record is for (rule 2): its title or remark. */
  readonly purpose?: (bundle: RecordPageBundle) => ReactNode;
  /** With `frame='document'`: how many cells are edited and unsaved, for the leave question ("Còn 9 ô chưa lưu"). */
  readonly dirtyCount?: number;
  /**
   * The page width (px) from which the side column stands beside the fields; narrower, it folds under them (the summary
   * first, then files and comments). A page whose fields hold a wide table asks for more (the invoices: 1100), so the table
   * keeps the room its columns need. Default 768.
   */
  readonly sideFromPx?: number;
  /** The registered type's key. */
  readonly type: string;
  readonly recordId: string;
  /** The type's tabs; the first holds the everyday information and every required field. */
  readonly tabs: readonly RecordTab[];
  /** The record's name in the header; by default its number, code or name. */
  readonly title?: (bundle: RecordPageBundle) => ReactNode;
  /** A short code written after the type's name in the small line above the title ("Mặt hàng MH00071"). */
  readonly code?: (bundle: RecordPageBundle) => ReactNode;
  /** The few numbers of "Tóm tắt", such as an amount and a due date. */
  readonly summary?: (bundle: RecordPageBundle) => readonly RecordSummaryItem[];
  /** The type's icons in "Thao tác nhanh", after Sao chép liên kết; only what the viewer may do. */
  readonly quickActions?: (
    bundle: RecordPageBundle,
  ) => readonly RecordQuickAction[];
  /** Buttons of the current status before ‹ › (record-page.md, header). */
  readonly secondaryActions?: (page: RecordPageContextValue) => ReactNode;
  /** The type's entries of the "…" menu, before Xoá. */
  readonly menuItems?: (bundle: RecordPageBundle) => readonly RecordMenuItem[];
  /** A step the type asks about in a dialog of its own ("Đóng đơn" lists what stops being awaited): true takes it over. */
  readonly takeStep?: (name: string, bundle: RecordPageBundle) => boolean;
  /**
   * "Tạo ▾": the types made next from this one that the viewer may create. By default the execution parts the
   * process offers whose type has a create page, linked with `?source=<type>:<id>`.
   */
  readonly createItems?: (
    bundle: RecordPageBundle,
  ) => readonly RecordCreateItem[];
  /** A field's name for "Hoạt động"; by default the common column names, else the field's key. */
  readonly fieldLabel?: (field: string) => string;
  /** The page of another record of this type: ‹ ›, Nhân bản. */
  readonly recordHref: (id: string) => string;
  /** The type's list: the breadcrumb's parent, and where Xoá goes. */
  readonly list?: { readonly label: string; readonly to: string };
  /** The type's form has changes not saved yet: "Chưa lưu", Lưu as the main button, and leaving asks. */
  readonly dirty?: boolean;
  /**
   * Saves the type's form. A rejection with field violations marks their tabs and moves to the first; the page reads
   * the record again after a save that resolves.
   */
  readonly onSave?: () => Promise<void>;
  /** Drops the form's changes when the person leaves without saving. */
  readonly onDiscard?: () => void;
  /**
   * `false` when the type draws its own save bar (a catalog's drawer: `DocBar` at the foot): the head then has neither the main
   * "Lưu" button nor the "Chưa lưu" label, so a page says it once. Default `true`.
   */
  readonly saveInHeader?: boolean;
  /**
   * Whether the page has a side column (wave 6a, rule 27). By default it has one only when it holds something besides
   * "Người": a number of `summary` or one of the blocks the page keeps; a page without it is one column and "Người" is the
   * last group of its body (drawn under the last tab by the page; a page that says `false` draws it itself, above its own
   * bar, with `RecordPeopleGroup`). A page whose numbers arrive after the first paint says `true` so the layout does not move.
   */
  readonly sideColumn?: boolean;
  /**
   * A column of the record's own, left of the tabs and there on every tab (the item: picture, stock, key fields). From 48rem
   * of page it stands beside the tab strip and the body, below that above them. Pass `sideColumn={false}` with it.
   */
  readonly leftColumn?: (page: RecordPageContextValue) => ReactNode;
  /** Project edition: dtvina, over the columns and the tabs: where the record stands in its work (`useRecordParts`). */
  readonly above?: (page: RecordPageContextValue) => ReactNode;
  /**
   * The view of a record in a project of short forms (`#components/short-form/view`): the two columns carry the marks of
   * the short frame and the type's name follows the number in the head. Give it with `leftColumn`.
   */
  readonly shortView?: boolean;
  /** No tab strip: the page is its first tab alone (a worker's work order on a phone). */
  readonly bareTabs?: boolean;
  /** A bar of the type's own at the pane's foot on every tab (the save bar of a form edited from several tabs). */
  readonly foot?: (page: RecordPageContextValue) => ReactNode;
  /** A read of the screen's own that answers the record page's bundle and more, in place of `GET …/page`. */
  readonly bundleFrom?: string;
  /**
   * The page's read, made by the screen around it with `useRecordRead`, so the screen has the record in the same render
   * as the page and never draws it a second time to learn it.
   */
  readonly read?: RecordRead;
  /** The phone's "Tóm tắt" block above the page; off while the page is a form, where the boxes already say it (R4-4). */
  readonly summaryFold?: boolean;
  /** Rows a type puts first in the "Người" group (`RecordPeopleGroup` `lead`), given the record's page. */
  readonly peopleLead?: (bundle: RecordPageBundle) => ReactNode;
  /**
   * `drawer` when the page is the body of a record's drawer over its list (`DocumentRecordDrawer`, docs/design/
   * drawer.md "Chứng từ và danh mục"): it leaves the shell's breadcrumb to the list. Either way it lays itself out by
   * its own width, not the screen's.
   */
  readonly presentation?: 'page' | 'drawer';
  /** The header's icon; a document's by default. */
  readonly icon?: LucideIcon;
  /** The header tile's colour when the record's own kind sets it (a stock entry: in, out or transfer); the type's by default. */
  readonly tone?: ReturnType<typeof documentTypeTone>;
  /** Labels beside the name, in the header and in "Tóm tắt". */
  readonly badges?: (bundle: RecordPageBundle) => ReactNode;
  /** True when the type's `badges` already say the status (an approved invoice: its payment status): the status path is then not drawn, so a page has one status label. */
  readonly singleStatus?: (bundle: RecordPageBundle) => boolean;
  /** The side column's blocks after "Tóm tắt"; all of them by default. */
  readonly blocks?: readonly RecordBlock[];
  /** `false` for a type without Bình luận: they are neither read nor shown. */
  readonly comments?: boolean;
  /** Buttons of the record's state that stay on a narrow page too, such as "Dùng lại". */
  /** `head.narrowHead`: the head is under 36rem, where a button hidden by CSS must not be drawn at all (rule 36). */
  readonly stateActions?: (
    page: RecordPageContextValue,
    head: { readonly narrowHead: boolean },
  ) => ReactNode;
  /**
   * `stateActions` as data, least to most important: the last is the main button, the others outlined. With
   * `fillActionsOnPhone` a phone draws the last two and puts the rest first in "…", so the head stays one row.
   */
  readonly stateSteps?: (page: RecordPageContextValue) => readonly RecordStep[];
  /** `stateActions` is the screen's main step: it stands after "…", outermost. Off: before "…". */
  readonly stateActionsLast?: boolean;
  /** The head's print button is the bold one while there is no main action; the state steps beside it are outlines. */
  readonly printPrimary?: boolean;
  /** "In" as a button of the head with this label (and no longer an entry of "…"), for who may print. */
  readonly headerPrintLabel?: string;
  /**
   * With `stateSteps`: while the record has no next step, a view's foot bar on a phone holds "In" alone and "Tạo ▾"
   * moves into the ⋯ menu, so that nothing there reads as the thing to do now.
   */
  readonly quietWithoutStep?: boolean;
  /**
   * On a phone the last button of the actions row takes the room left in it, and a "In" button (`headerPrintLabel`)
   * moves into "…" when the record has a next step to show there.
   */
  readonly fillActionsOnPhone?: boolean;
  /** The record draws its own main button into a phone view's foot (`ViewSlots.buttons`): "In" goes to "…". */
  readonly ownsFoot?: (page: RecordPageContextValue) => boolean;
  /** A draft's send step leaves the head on a phone: the page's own form bar draws it (`useSubmitStep`, `DocBar` `send`). */
  readonly submitInBarOnPhone?: boolean;
  /** The same at every width: this record's form draws its send step in its own bar (a short purchase invoice). */
  readonly submitInBar?: boolean;
  /** Xoá as the type asks it, in place of the page's own confirmation. */
  readonly onDelete?: (bundle: RecordPageBundle) => void;
  /** Why Xoá cannot be used now: the entry stays in the menu, disabled, with this reason under it. */
  readonly deleteBlocked?: (bundle: RecordPageBundle) => string | undefined;
  /** Data scopes whose announced changes read this record again (`announceDataChange`). */
  readonly watch?: readonly string[];
  /** What the type does around the submit step: ask first, show a refusal at its cell (accounting documents). */
  readonly submitGate?: SubmitGate;
  /** Where "Sửa đổi" opens the new form, for a type whose own screen is not its registered create page. */
  readonly amendPath?: string;
  /** `false` for a record that cannot be copied (a return is made from its source): no "Nhân bản", no "Sửa đổi". */
  readonly copyable?: boolean;
}

/** The common columns' names (`documents.columns.*`); a type passes `fieldLabel` for its own fields. */
const COMMON_FIELDS = new Set([
  'number',
  'referenceNo',
  'unitId',
  'ownerId',
  'createdById',
  'updatedById',
  'status',
  'createdAt',
  'updatedAt',
  'code',
  'active',
]);

function defaultTitle(record: RecordPageBundle['record']): string {
  for (const key of ['number', 'code', 'name', 'title'])
    if (typeof record[key] === 'string' && record[key]) return record[key];
  return String(record.id);
}

function useCreateLinks(): (type: string) => string | undefined {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  return useCallback(
    (type) => links.creates.find((entry) => entry.type === type)?.path,
    [links],
  );
}

/**
 * Keeps two lengths on the page's root for the sticky side column: the height of the sticky header block, and the
 * height of the scroller the page sits in (the shell's `main`), so the column fits under the header and scrolls on
 * its own. Also reports whether the page is wide enough for the side column.
 */
/**
 * What the last record measured for each window width, so the next one is drawn at its width at the first pass instead
 * of once narrow and then again (.agents/rules/performance.md). Before anything was measured a wide window is guessed
 * wide; the observer corrects a wrong guess.
 */
const measured = new Map<string, { wide: boolean; wideFrame: boolean }>();

function usePageFrame(sideFromPx: number): {
  readonly attachRoot: (node: HTMLDivElement | null) => void;
  readonly attachSticky: (node: HTMLDivElement | null) => void;
  /** The tab strip: it sticks under the head row (tall-body.md, rule 38); the band above it scrolls away. */
  readonly attachStrip: (node: HTMLDivElement | null) => void;
  readonly wide: boolean;
  /** From 64rem of page: the document frame's two columns (the frame's own rule, `DocumentFrame`). */
  readonly wideFrame: boolean;
  /** Under 42rem of page the head does not fit its arrows: ‹ › move into "…" (rule 36). */
  readonly narrowHead: boolean;
  /** The bar under both columns reports its height, so the columns leave it room. */
  readonly attachBar: (node: HTMLElement | null) => void;
} {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [sticky, setSticky] = useState<HTMLDivElement | null>(null);
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  // oxlint-disable-next-line react/hook-use-state
  const [kept] = useState(() => {
    const key = `${sideFromPx}:${window.innerWidth}`;
    // Without an observer nothing would correct a remembered or guessed width (the tests' DOM).
    if (typeof ResizeObserver === 'undefined')
      return { key, wide: false, wideFrame: false };
    const guess = window.innerWidth >= 1280;
    return { key, ...(measured.get(key) ?? { wide: guess, wideFrame: guess }) };
  });
  const [wide, setWide] = useState(kept.wide);
  const [wideFrame, setWideFrame] = useState(kept.wideFrame);
  const [narrowHead, setNarrowHead] = useState(false);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!root) return;
    // Everything that reads the layout runs from the observer, after the browser has laid the record out: a reading at
    // mount, or one after a custom property was written, lays the whole record out once more.
    let scroller: HTMLElement | null | undefined;
    const findScroller = () => {
      let node: HTMLElement | null = root.parentElement;
      while (node && !/(auto|scroll)/.test(getComputedStyle(node).overflowY))
        node = node.parentElement;
      return node;
    };
    // A custom property on the root restyles the whole record, so it is written only when its value changed.
    const put = (name: string, pixels: number): void => {
      const value = `${pixels}px`;
      if (root.style.getPropertyValue(name) !== value)
        root.style.setProperty(name, value);
    };
    const lengths = () => {
      if (scroller === undefined) {
        scroller = findScroller();
        if (scroller) observer?.observe(scroller);
      }
      // All of it is read before any of it is written.
      const head = sticky?.offsetHeight ?? 0;
      const under = strip?.offsetHeight ?? 0;
      const view = scroller?.clientHeight;
      const foot = bar?.offsetHeight ?? 0;
      // Two lengths: the head row alone (the strip sticks under it) and the head row with the strip (what the columns and the
      // line table's head stick under). The band between them scrolls away, so it is in neither.
      if (sticky) {
        put('--record-head-height', head);
        put('--record-sticky-height', head + under);
      }
      if (view !== undefined) put('--record-viewport-height', view);
      put('--record-bar-height', foot);
    };
    // The observer reports every size once when it starts, before the first paint, so `wide` is right on screen.
    const observer: ResizeObserver | undefined =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            const width = root.clientWidth;
            const rem =
              parseFloat(getComputedStyle(document.documentElement).fontSize) ||
              16;
            // A hidden (kept) record measures 0 and says nothing about the next one.
            if (width)
              measured.set(kept.key, {
                wide: width >= sideFromPx,
                wideFrame: width >= 64 * rem,
              });
            setWide(width >= sideFromPx);
            setWideFrame(width >= 64 * rem);
            // 42rem, not 36: a tablet's drawer (about 40rem) with ‹ › beside "…" and × leaves the number and its status
            // chip less than their 16rem, so the chip dropped under the number (rule 36, K2u-a review 2026-12-16).
            setNarrowHead(width < 42 * rem);
            lengths();
          });
    if (!observer) return lengths();
    observer.observe(root);
    if (bar) observer.observe(bar);
    if (sticky) observer.observe(sticky);
    if (strip) observer.observe(strip);
    return () => observer.disconnect();
  }, [root, sticky, strip, bar, sideFromPx, kept]);
  return {
    attachRoot: setRoot,
    attachSticky: setSticky,
    attachStrip: setStrip,
    wide,
    wideFrame,
    narrowHead,
    attachBar: setBar,
  };
}

function ReasonDialog({
  step,
  busy,
  onCancel,
  onConfirm,
}: {
  readonly step: {
    readonly name: string;
    readonly label: string;
    readonly required: boolean;
    /** The box's title and first sentence when the step's name alone does not say what happens. */
    readonly title?: string;
    readonly text?: string;
  } | null;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: (reason: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <FormDialog
      open={step !== null}
      onClose={onCancel}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={CircleHelp} tone='slate' />}
          title={step?.title ?? step?.label ?? ''}
        />
      }
      footer={
        <OverlayFooter
          cleanText=' '
          // "Huỷ" beside "Huỷ đơn" is pressed by mistake.
          cancelLabel={
            step?.name === 'cancel' ? t('shortForms.dismiss') : undefined
          }
          primary={{
            label: step?.label ?? '',
            busy,
            disabled: step?.required === true && !reason.trim(),
            onClick: () => onConfirm(reason.trim()),
          }}
        />
      }
    >
      <FormSection
        description={step?.text ?? t('recordPage.reason.description')}
      >
        <FormField
          id='record-step-reason'
          label={t(
            step?.required
              ? 'recordPage.reason.required'
              : 'recordPage.reason.optional',
          )}
        >
          <Textarea
            id='record-step-reason'
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        </FormField>
      </FormSection>
    </FormDialog>
  );
}

/** The types whose "Tiếp tục" says what it brings back: a closed one is reopened, a paused one goes on. */
const AGAIN_TYPES: readonly string[] = [
  'salesOrder',
  'purchaseOrder',
  'materialRequest',
  'workOrder',
];

/** The steps of the execution part and Huỷ, offered in "…" when allowed (record-page.md, header). */
const MENU_STEPS: Readonly<Record<string, { required: boolean }>> = {
  pause: { required: false },
  resume: { required: false },
  close: { required: true },
};

/** `held`: the record is already in hand and only waits for the next frame, so no grey blocks flash under the head. */
function LoadingPage({ held }: { readonly held: boolean }): ReactElement {
  const { pathname } = useLocation();
  // What the list row said, shown at once while the record is read.
  const preview = recordPreview(pathname);
  // In its drawer the expand button and the × take their places in this row, as in the loaded head; left to the
  // drawer they lay over the number.
  const drawerHead = useDrawerHeadControls();
  return (
    <div className='grid gap-4 p-4 sm:p-6' aria-busy='true'>
      <div className='flex items-start gap-3'>
        {drawerHead?.start}
        <div className='min-w-0 flex-1'>
          {preview ? (
            <div data-slot='record-preview' className='grid gap-1'>
              <h2 className='text-20 font-bold tabular-nums'>
                {preview.title}
              </h2>
              <p className='flex flex-wrap gap-x-4 gap-y-1 text-14 text-muted-foreground'>
                {preview.parts.map((part) => (
                  <span key={part}>{part}</span>
                ))}
              </p>
            </div>
          ) : held ? null : (
            <Skeleton className='h-10 w-72 max-w-full' />
          )}
        </div>
        {drawerHead?.end}
      </div>
      {held ? null : (
        <>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-48 w-full' />
        </>
      )}
    </div>
  );
}

function ErrorPage({
  error,
  retry,
  list,
}: {
  readonly error: unknown;
  readonly retry: () => void;
  readonly list?: RecordPageProps['list'];
}): ReactElement {
  const { t } = useTranslation();
  const origin = useReturnOrigin();
  const goOrigin = useGoOrigin();
  const head = useDrawerHeadControls();
  const status = (error as { status?: number } | null)?.status;
  const key =
    status === 404 ? 'notFound' : status === 403 ? 'forbidden' : 'failed';
  return (
    <div role='alert' className='grid gap-3 p-4 sm:p-6'>
      {/* A bare drawer's buttons stand in this row, not over the first words of the title (bug #153). */}
      <div className='flex items-center gap-2'>
        {head?.start}
        <h1 className='min-w-0 flex-1 font-heading text-xl font-semibold'>
          {t(`recordPage.errors.${key}.title`)}
        </h1>
        {head?.end}
      </div>
      <p className='max-w-xl text-sm text-muted-foreground'>
        {t(`recordPage.errors.${key}.description`)}
      </p>
      <div className='flex flex-wrap gap-2'>
        {key === 'failed' ? (
          <Button variant='outline' onClick={retry}>
            {t('recordPage.retry')}
          </Button>
        ) : null}
        {origin ? (
          <Button variant='outline' onClick={() => void goOrigin(origin)}>
            {t('recordPage.backToList', { list: origin.label })}
          </Button>
        ) : list ? (
          <Button
            variant='outline'
            render={<Link to={list.to} />}
            nativeButton={false}
          >
            {t('recordPage.backToList', { list: list.label })}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

type RecordBundleAnswer = {
  data: RecordPageBundle;
  paper?: Readonly<Record<string, readonly { id: string }[]>>;
};

// eslint-disable-next-line react-refresh/only-export-components -- the page and the hook that reads for it are one thing
export function useRecordRead(
  type: string,
  recordId: string,
  from?: string,
  active = true,
) {
  return useListData<RecordBundleAnswer>(from ?? bundlePath(type, recordId), {
    keepPreviousData: true,
    active,
  });
}

export type RecordRead = ReturnType<typeof useRecordRead>;

/**
 * The shared page of one record (docs/design/record-page.md): a sticky header with the status and the actions, the
 * type's tabs (the open one in `detailTab` of the URL) and the Nhật ký tab after them, the 320px side column, and Bình
 * luận under every tab. Below 48rem of page width the side column folds into one block under the header. The same page views and edits:
 * a draft or a returned document is editable when the person may update it; anything else reads only. One request
 * (`GET …/page`) returns the record with the side column's light blocks; the first page of comments or of activity is
 * read when its tab is open.
 */
export function RecordPage(props: RecordPageProps): ReactElement {
  const { type, recordId, list, presentation = 'page' } = props;
  const own = useRecordRead(type, recordId, props.bundleFrom, !props.read);
  const bundle = props.read ?? own;
  // A record opens with one read (performance.md, "Opening a record in one round"): the comments and the activity wait
  // for their tabs, their counts come with the bundle.
  const [params] = useSearchParams();
  const openTab =
    params.get('detailTab') ?? (params.has('comment') ? COMMENTS_TAB : null);
  const comments = useFeedFirstPage<RecordComment>(
    `${recordPath(type, recordId)}/comments`,
    undefined,
    props.comments !== false && openTab === COMMENTS_TAB,
  );
  const activity = useFeedFirstPage<RecordActivity>(
    `${recordPath(type, recordId)}/activity`,
    undefined,
    openTab === LOG_TAB,
  );
  const data = bundle.data?.data;
  const status = (data?.record as { status?: unknown } | undefined)?.status;
  // A record that is read, not typed in, stays under its list when it closes (`kept-drawers.tsx`).
  useKeepDrawer(
    Boolean(data) && status !== 'draft' && status !== 'returned',
    recordId,
  );
  // Project edition: dtvina, the money, the state and the entries of "Tạo" of an order.
  const ours = useRecordParts(props, status);
  // The head from the list is drawn first, the record in the frame after it.
  const painted = useAfterPaint();
  const onScreen = data?.record;
  useEffect(() => {
    if (onScreen) showRecord(type, onScreen);
  }, [type, onScreen]);
  usePageBreadcrumb(
    presentation === 'drawer'
      ? null
      : list
        ? [
            { label: list.label, to: list.to },
            ...(data
              ? [
                  {
                    label: String(defaultTitle(data.record)),
                    to: props.recordHref(recordId),
                  },
                ]
              : []),
          ]
        : [],
  );
  if (bundle.error && !data)
    return <ErrorPage error={bundle.error} retry={bundle.reload} list={list} />;
  if (!data || !painted) return <LoadingPage held={Boolean(data)} />;
  return (
    <PaperRowsContext.Provider value={bundle.data?.paper}>
      <LoadedRecordPage
        {...props}
        {...ours}
        data={data}
        reloadBundle={bundle.reload}
        feed={comments}
        activity={activity}
      />
    </PaperRowsContext.Provider>
  );
}

/** The name of a step inside a sentence: Vietnamese puts it after "Đã", where it reads as a verb in lower case ("Đã huỷ"). */
function stepWord(label: string, language: string): string {
  return language.startsWith('vi')
    ? label.charAt(0).toLocaleLowerCase('vi') + label.slice(1)
    : label;
}

function LoadedRecordPage({
  type,
  recordId,
  tabs: givenTabs,
  title: titleOf,
  code: codeOf,
  summary: summaryOf,
  quickActions: quickActionsOf,
  secondaryActions,
  menuItems,
  takeStep,
  createItems,
  fieldLabel: givenFieldLabel,
  recordHref,
  list,
  dirty = false,
  onSave,
  onDiscard,
  data,
  reloadBundle,
  feed,
  activity,
  icon,
  tone: toneOverride,
  badges: badgesOf,
  singleStatus: singleStatusOf,
  blocks,
  comments = true,
  sideFromPx = WIDE_PX,
  frame = 'record',
  propertyColumn = false,
  ledgerType,
  typeLabel,
  draftHasPreview = true,
  purpose: purposeOf,
  dirtyCount,
  stateActions,
  stateSteps,
  stateActionsLast = false,
  printPrimary = false,
  headerPrintLabel,
  quietWithoutStep,
  fillActionsOnPhone = false,
  submitInBarOnPhone = false,
  ownsFoot,
  submitInBar = false,
  onDelete,
  deleteBlocked,
  watch,
  submitGate,
  amendPath,
  copyable = true,
  saveInHeader = true,
  summaryFold = true,
  peopleLead,
  sideColumn,
  leftColumn,
  above,
  shortView = false,
  bareTabs = false,
  foot,
}: RecordPageProps & {
  readonly data: RecordPageBundle;
  readonly reloadBundle: () => void;
  readonly feed: FeedFirstPage<RecordComment>;
  readonly activity: FeedFirstPage<RecordActivity>;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const phone = useIsMobile();
  // "In" (.agents/rules/print.md): the print screen of this record, for someone who holds `erp.print` `print`.
  const print = usePrint();
  // In its drawer the page's head holds the drawer's expand button first and its × last (owner, 2026-11-24).
  const drawerHead = useDrawerHeadControls();
  const drawerStart = drawerHead?.start ?? null;
  const closeOnly = !drawerStart && Boolean(drawerHead?.end);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const openedFrom: unknown = location.state;
  const origin = useReturnOrigin();
  const goOrigin = useGoOrigin();
  const linkTo = useLinkTo();
  const createPath = useCreateLinks();
  const {
    attachRoot,
    attachSticky,
    attachStrip,
    wide: roomForSide,
    wideFrame,
    narrowHead,
    attachBar,
  } = usePageFrame(sideFromPx);
  // The places the tab's component draws its parts into (`propertyColumn`, `#components/record-frame/slots`).
  const [aboveNode, setAboveNode] = useState<HTMLElement | null>(null);
  // The head's one-line summary of the band (rule 38): the frame offers the strings, the page shows them while the band is
  // scrolled out of view (one IntersectionObserver, no scroll listener).
  const [bandSummary, setBandSummary] = useState<readonly string[] | null>(
    null,
  );
  const [bandOut, setBandOut] = useState(false);
  useEffect(() => {
    if (
      !aboveNode ||
      !bandSummary ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    let scroller: HTMLElement | null = aboveNode.parentElement;
    while (
      scroller &&
      !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)
    )
      scroller = scroller.parentElement;
    const head =
      parseFloat(
        aboveNode
          .closest<HTMLElement>('[data-slot=record-page]')
          ?.style.getPropertyValue('--record-head-height') ?? '',
      ) || 0;
    const observer = new IntersectionObserver(
      ([entry]) => setBandOut(!entry.isIntersecting),
      {
        root: scroller, // One pixel more than the head: a band that just touches the head's lower edge is out, so the summary shows once the strip has stuck.
        rootMargin: `-${Math.round(head) + 1}px 0px 0px 0px`,
      },
    );
    observer.observe(aboveNode);
    return () => {
      observer.disconnect();
      setBandOut(false);
    };
  }, [aboveNode, bandSummary]);
  const scrollToTop = (): void => {
    let scroller: HTMLElement | null = aboveNode?.parentElement ?? null;
    while (
      scroller &&
      !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)
    )
      scroller = scroller.parentElement;
    scroller?.scrollTo({ top: 0 });
  };
  const [summaryNode, setSummaryNode] = useState<HTMLElement | null>(null);
  const [propertiesNode, setPropertiesNode] = useState<HTMLElement | null>(
    null,
  );
  const [barNode, setBarNode] = useState<HTMLElement | null>(null);
  // A new function on every draw was detached and attached again at each commit, two state updates that drew this whole
  // screen once more every time (.agents/rules/performance.md).
  const attachBarNode = useCallback(
    (node: HTMLDivElement | null) => {
      setBarNode(node);
      attachBar(node);
    },
    [attachBar],
  );
  const slots = useMemo<RecordSlotNodes>(
    () => ({
      above: aboveNode,
      summary: summaryNode,
      properties: propertiesNode,
      bar: barNode,
    }),
    [aboveNode, summaryNode, propertiesNode, barNode],
  );
  // A document frame keeps its totals in the tab's own frame, so the page has no side column to stand beside it.
  const documentFrame = frame === 'document';
  const wide = roomForSide && !documentFrame;
  // A side column only when it holds more than "Người" (rule 27); otherwise one column and "Người" closes the body.
  const hasSide = sideColumn ?? sideHasContent(summaryOf?.(data) ?? [], blocks);
  const columns = wide && hasSide;
  const [refreshKey, setRefreshKey] = useState(0);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<{
    name: string;
    label: string;
    required: boolean;
    title?: string;
    text?: string;
  } | null>(null);
  const [stepBusy, setStepBusy] = useState(false);
  // A refused cancel says why inside its own box, with the papers that hold it, and offers no second press.
  const [cancelRefused, setCancelRefused] = useState<{
    readonly words: string;
    readonly numbers: readonly string[];
    readonly title?: string;
    readonly text?: string;
  }>();
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Steps, Nhân bản and Xoá each run under one operation key that a retry of the same click reuses; the step's
  // request id is that key on the server (submission.md; documents.md, "Submission keys"). Separate controllers: an
  // unconfirmed Xoá does not hold back a step, nor the reverse. The steps' controller is replaced when the process
  // version changes: the record moved on, so the outcome of an earlier step is known.
  const stepSubmissions = useSubmissions();
  const copySubmission = useSubmission();
  const removeSubmission = useSubmission();

  const editable = isEditable(data);
  // A document frame asks the three-way question of docs/design/accounting-ui.md, luồng 8 ("Còn N ô chưa lưu": save and leave,
  // discard, stay); every other record keeps the two-way one. `save` is declared below, so the question reaches it by a ref.
  const saveForLeaveRef = useRef<() => Promise<boolean>>(async () => false);
  const leave = usePageLeave(dirty && editable, saving, onDiscard, {
    save:
      frame === 'document' && onSave
        ? () => saveForLeaveRef.current()
        : undefined,
    summary:
      frame === 'document' && onSave
        ? t('doc.leave.title', { count: dirtyCount ?? 1 })
        : undefined,
  });
  const reload = useCallback(() => {
    reloadBundle();
    setRefreshKey((key) => key + 1);
  }, [reloadBundle]);
  useDataChange(watch, reload);
  // A decision or a queued step ran: views that read this document by their own path (the figures of a short view:
  // what is still owed) and the list behind the drawer read it again too, not only the record page.
  const changed = useCallback(() => {
    announceDataChange({ scopes: [`documents/${type}`] });
    reload();
  }, [reload, type]);

  // Where the one foot of a saved draft is drawn.
  const [footNode, setFootNode] = useState<HTMLDivElement | null>(null);
  const [pageNode, setPageNode] = useState<HTMLDivElement | null>(null);
  const [footBars, setFootBars] = useState(0);
  const registerBar = useCallback(() => {
    setFootBars((count) => count + 1);
    return () => setFootBars((count) => count - 1);
  }, []);
  const afterPress = useFootPress(footNode);
  const attachPage = useCallback(
    (node: HTMLDivElement | null) => {
      attachRoot(node);
      setPageNode(node);
    },
    [attachRoot],
  );

  // The type's tabs, then "Nhật ký", which every record page has and no type declares (components.md, "A record's
  // change log is its own Nhật ký tab"): reading the activity needs only the right to view the record, so it is never
  // hidden from someone who sees the page.
  // Comments are a tab of every record screen, after the type's own and before the log (rule 25).
  // The comments block's own count (it moves when a comment is sent or deleted); until it reports, the bundle's.
  const [commentTotal, setCommentTotal] = useState<number | undefined>();
  const logPage: ActivityPage | undefined = activity.data?.data;
  const logCount = logPage?.counts?.all ?? data.activityCount;
  const rawStatus = (data.record as Record<string, unknown>).status;
  const statusText = typeof rawStatus === 'string' ? rawStatus : '';
  // Kế toán off: the books are kept underneath and the ledger endpoint is closed, so nothing of it is asked.
  const booksOff = useFeatureOff('accounting');
  const shortEdition = useFeatureOff('fullEntry');
  // The send step of the one foot of a saved draft; a catalog record and every other screen ask for nothing.
  const sendOnce = useOneRun();
  const draftStep = useSubmitStep({
    type,
    recordId,
    onChanged: reload,
    gate: submitGate,
    active:
      shortEdition &&
      !shortView &&
      data.type.kind === 'document' &&
      (statusText === 'draft' || statusText === 'returned'),
  });
  const ledgerCount = useLedgerCount(
    ledgerType ?? '',
    recordId,
    statusText,
    refreshKey,
    ledgerType !== undefined &&
      !booksOff &&
      (draftHasPreview ||
        (statusText !== 'draft' && statusText !== 'returned')),
  );
  // "Quy trình" (D-2): who passed the document, who it waits on and where it goes then.
  const { road, reload: reloadRoad } = useDocumentRoad(
    type,
    recordId,
    data.type.kind === 'document',
  );
  const marks = useMemo(
    () => lineMarks(road, i18n.language),
    [road, i18n.language],
  );
  const roadOfStatus = useRef(statusText);
  useEffect(() => {
    if (roadOfStatus.current === statusText) return;
    roadOfStatus.current = statusText;
    reloadRoad();
  }, [statusText, reloadRoad]);
  const tabs = useMemo<RecordTab[]>(
    () => [
      ...withRoad(
        givenTabs
          .filter(
            (tab) =>
              !tab.hidden &&
              tab.value !== LOG_TAB &&
              tab.value !== COMMENTS_TAB,
          )
          .map((tab) =>
            tab.value === 'ledger' && ledgerCount !== undefined
              ? { ...tab, count: ledgerCount }
              : tab,
          ),
        road && hasRoad(road)
          ? {
              value: ROAD_TAB,
              label: t('docRoad.tab'),
              content: <KeptRoadTab road={road} type={type} />,
            }
          : null,
      ),
      ...(comments
        ? [
            {
              value: COMMENTS_TAB,
              label: t('doc.frame.commentsTab'),
              count: commentTotal ?? data.commentCount,
              content: null,
            },
          ]
        : []),
      {
        value: LOG_TAB,
        label: t('doc.frame.logTab'),
        count: logCount,
        content: null,
      },
    ],
    [
      givenTabs,
      t,
      comments,
      data.commentCount,
      commentTotal,
      logCount,
      ledgerCount,
      road,
      type,
    ],
  );
  // A notice links to `?comment=<id>` alone: it lands on the comments.
  const activeTab = resolveTab(
    searchParams.get('detailTab') ??
      (searchParams.has('comment') ? COMMENTS_TAB : null),
    tabs,
  );
  // A tab's body (and what it reads) is drawn once the tab has been opened, then kept, so what is half typed stays.
  // The first tab holds the form that the page's own save and send go through: it is drawn from the start.
  const [visited, setVisited] = useState<ReadonlySet<string>>(new Set());
  if (!visited.has(activeTab)) setVisited(new Set([...visited, activeTab]));
  const firstTab = leftColumn ? undefined : tabs[0]?.value;
  const failedTabs = useMemo(
    () => tabsWithErrors(tabs, errors),
    [tabs, errors],
  );
  // The leave object is new on every draw, its functions are not; `save` must stay the same for `TabBody`.
  const allowLeave = leave.allow;
  const showTab = useCallback(
    (value: string) => {
      // Switching tabs is not leaving: the guard lets this one navigation through.
      allowLeave();
      setSearchParams(
        (params) => {
          const next = new URLSearchParams(params);
          // Leaving the comments forgets the linked one, or the address would bring the tab back.
          if (value !== COMMENTS_TAB) next.delete('comment');
          if (value === tabs[0]?.value) next.delete('detailTab');
          else next.set('detailTab', value);
          return next;
        },
        // The history state carries where the record was opened from (`#lib/return-origin`); a tab is not a new place.
        { replace: true, state: openedFrom },
      );
    },
    [allowLeave, openedFrom, setSearchParams, tabs],
  );

  // Once the refused cells are being typed in again, or the record is left, the strip is an ordinary one.
  const replaceErrors = useCallback<typeof setErrors>((next) => {
    if (typeof next !== 'function' && !Object.keys(next).length)
      setSendRefused(undefined);
    setErrors(next);
  }, []);
  useEffect(() => () => setSendRefused(undefined), [recordId]);
  // A new paper refused at "Xác nhận" says it here as a saved draft does (#308): at its cells when the type can place it,
  // else in a strip of its own. A tick later, so the page's own parts are there to take it.
  const [handed, setHanded] = useState(() => claimRefused(recordId));
  const [unplaced, setUnplaced] = useState(false);
  useEffect(() => {
    if (!handed || unplaced) return;
    const timer = window.setTimeout(() => {
      if (submitGate?.onError?.(handed.error, true)) {
        setSendRefused(handed.kind);
        dropRefused(recordId);
        setHanded(undefined);
      }
    });
    return () => window.clearTimeout(timer);
  });
  // Nothing placed it after the page settled.
  useEffect(() => {
    if (!handed) return;
    const timer = window.setTimeout(() => setUnplaced(true), 1500);
    return () => window.clearTimeout(timer);
  }, [handed]);
  // `quiet`: the save that comes before "Gửi" or "Xác nhận" says nothing of its own — the step's answer is what is read.
  const save = useCallback(
    async (quiet?: boolean): Promise<boolean> => {
      if (!onSave || saving) return false;
      setSaving(true);
      setSendRefused(undefined);
      try {
        await onSave();
        setErrors({});
        if (quiet !== true)
          toaster.show({ type: 'success', title: t('recordPage.saved') });
        reload();
        return true;
      } catch (error) {
        const fields = fieldErrorsOf(error);
        setErrors(fields);
        // A field failing in a tab not on screen: move to the first tab with an error (record-page.md, "Hàng tab").
        const failed = tabsWithErrors(tabs, fields);
        if (failed.length && !failed.includes(activeTab)) showTab(failed[0]);
        const reason = (error as { reason?: string } | null)?.reason;
        toaster.show({
          type: 'error',
          id: `document-locked:${recordId}`,
          action: unlockActionOf(error, {
            api,
            type,
            recordId,
            label: t('accounting.submissionQueue.lock.unlock'),
            onUnlocked: () => {
              toaster.close(`document-locked:${recordId}`);
              toaster.show({
                type: 'success',
                title: t('accounting.submissionQueue.lock.unlocked'),
              });
              reload();
            },
            onFailed: () =>
              toaster.show({
                type: 'error',
                title: t('accounting.submissionQueue.lock.unlockFailed'),
              }),
          }),
          title: Object.keys(fields).length
            ? t('recordPage.saveInvalid')
            : reason
              ? t(`docs.errors.${reason}`, {
                  defaultValue: t('recordPage.saveFailed'),
                })
              : t('recordPage.saveFailed'),
        });
        return false;
      } finally {
        setSaving(false);
      }
    },
    [
      onSave,
      saving,
      toaster,
      t,
      reload,
      tabs,
      activeTab,
      showTab,
      api,
      type,
      recordId,
    ],
  );
  // "Lưu rồi đi": true when the save went through, so the page can be left.
  useLayoutEffect(() => {
    saveForLeaveRef.current = async () => {
      if (!onSave) return false;
      try {
        await onSave();
        setErrors({});
        reload();
        return true;
      } catch (error) {
        setErrors(fieldErrorsOf(error));
        return false;
      }
    };
  }, [onSave, reload]);
  // Ctrl+S (⌘S) saves while there is something to save.
  useEffect(() => {
    if (!onSave || !editable) return;
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (dirty) void save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onSave, editable, dirty, save]);

  const task = useListData<{ data: TaskDetail }>(
    data.approval.taskId ? taskPath(data.approval.taskId) : '',
    { active: Boolean(data.approval.taskId) },
  );
  const taskDetail = data.approval.taskId ? task.data?.data : undefined;

  const record = data.record;
  const title = titleOf ? titleOf(data) : defaultTitle(record);
  // Stable, as every name in `SEEN_BY_TABS` that is a function: a new one at each draw drew the whole form again.
  const latestLabel = useLatest(givenFieldLabel);
  const fieldLabel = useCallback(
    (field: string) =>
      latestLabel()?.(field) ??
      (COMMON_FIELDS.has(field) ? t(`documents.columns.${field}`) : field),
    [latestLabel, t],
  );
  const latestSave = useLatest(save);
  const saveNow = useCallback(async () => {
    await latestSave()();
  }, [latestSave]);
  // The screens write the list in place, so it is a new one at each draw of theirs.
  const blockKey = blocks?.join(' ');
  const heldBlocks = useMemo(() => blocks, [blockKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const context: RecordPageContextValue = {
    bundle: data,
    title,
    summary: summaryOf?.(data) ?? [],
    badges: badgesOf?.(data),
    singleStatus: singleStatusOf?.(data) ?? false,
    blocks: heldBlocks,
    quickActions: quickActionsOf?.(data) ?? [],
    editable,
    errors,
    replaceErrors: replaceErrors,
    save: saveNow,
    saving,
    reload,
    refreshKey,
    linkTo,
    fieldLabel,
  };

  const status = record.status;
  const neighbours = neighboursOf(type, recordId);
  const tone = toneOverride ?? documentTypeTone(type, data.type.tone);
  const process = data.process;
  const isDocument = data.type.kind === 'document';
  const creates: readonly RecordCreateItem[] =
    createItems?.(data) ??
    (isStatus(status) && (status === 'approved' || status === 'active')
      ? (process?.progress ?? []).flatMap((part) => {
          const path =
            part.creatable === false ? undefined : createPath(part.type);
          return path
            ? [
                {
                  key: part.key,
                  label: t(part.title, { defaultValue: part.title }),
                  to: `${path}?${new URLSearchParams({ source: `${type}:${recordId}` })}`,
                },
              ]
            : [];
        })
      : []);
  const menuSteps = (process?.transitions ?? []).filter(
    (item) => item.allowed && item.name in MENU_STEPS,
  );
  // A draft has Xoá and no Huỷ (Frappe's draft form has Delete only); the step stays on the server for the API and the lists.
  const canCancel =
    data.permissions.cancel &&
    record.status !== 'draft' &&
    (process?.transitions ?? []).some(
      (item) => item.name === 'cancel' && item.allowed,
    );
  // Frappe deletes a draft and a cancelled document (delete_doc.py); a submitted one is cancelled first.
  const canDelete =
    data.permissions.delete &&
    (data.type.kind === 'catalog' || editable || record.status === 'cancelled');

  async function runStep(name: string, reason: string): Promise<void> {
    setStepBusy(true);
    try {
      const [path, json] =
        name === 'cancel'
          ? [
              `${recordPath(type, recordId)}/cancel`,
              { mark: shownMark(type, recordId) },
            ]
          : [
              `${recordPath(type, recordId)}/transitions/${name}`,
              {
                ...(reason ? { reason } : {}),
                expectVersion: process?.version,
                mark: shownMark(type, recordId),
              },
            ];
      const sent = await stepSubmissions.run(
        'step',
        String(process?.version ?? ''),
        { path, json },
        (key, signal) =>
          api
            .request<
              | {
                  data?: {
                    queued?: {
                      id: string;
                      action?: 'submit' | 'cancel';
                      alreadyQueued?: boolean;
                    };
                  };
                }
              | undefined
            >({
              path,
              method: 'POST',
              json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then((answer) => ({ queued: answer?.data?.queued })),
      );
      if (!sent) return;
      // The list behind the drawer shows the new state at once, not at its next visit.
      announceDataChange({ scopes: [`documents/${type}`] });
      // More than 100 lines: the step is done by a background job, and the person is told how it ended (`queue_submission`).
      if (sent.queued) {
        showQueuedToast(toaster, t, (to) => void navigate(to), sent.queued);
        setStep(null);
        reload();
        return;
      }
      toaster.show({
        type: 'success',
        title: t('recordPage.stepDone', {
          // "Đã huỷ", not "Huỷ: xong": the Vietnamese sentence takes the step's name as a verb, in lower case.
          step: stepWord(step?.label ?? name, i18n.language),
        }),
      });
      setStep(null);
      reload();
    } catch (error) {
      const why = (error as { reason?: string } | null)?.reason;
      const named = refusalData(error);
      if (
        name === 'cancel' &&
        why &&
        // A locked document offers its unlock button on the toast.
        why !== 'DOCUMENT_LOCKED' &&
        !isPendingSubmission(error)
      ) {
        setCancelRefused({
          words: t(`docs.errors.${why}`, {
            ...named,
            defaultValue: t('recordPage.stepFailed'),
          }),
          numbers: typeof named.list === 'string' ? named.list.split(', ') : [],
        });
        return;
      }
      toaster.show({
        type: 'error',
        id: `document-locked:${recordId}`,
        action: unlockActionOf(error, {
          api,
          type,
          recordId,
          label: t('accounting.submissionQueue.lock.unlock'),
          onUnlocked: () => {
            toaster.close(`document-locked:${recordId}`);
            toaster.show({
              type: 'success',
              title: t('accounting.submissionQueue.lock.unlocked'),
            });
            reload();
          },
          onFailed: () =>
            toaster.show({
              type: 'error',
              title: t('accounting.submissionQueue.lock.unlockFailed'),
            }),
        }),
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : why
            ? t(`docs.errors.${why}`, {
                ...refusalData(error),
                defaultValue: t('recordPage.stepFailed'),
              })
            : t('recordPage.stepFailed'),
      });
    } finally {
      setStepBusy(false);
    }
  }

  async function duplicate(): Promise<void> {
    try {
      const path = `${recordPath(type, recordId)}/duplicate`;
      const copied = await copySubmission.run({ path }, (key, signal) =>
        api
          .request<{ data: { id: string } }>({
            path,
            method: 'POST',
            json: {},
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!copied) return;
      announceDataChange({ scopes: [`documents/${type}`] });
      toaster.show({ type: 'success', title: t('recordPage.duplicated') });
      void navigate(recordHref(String(copied.id)));
    } catch (error) {
      settleSubmission(copySubmission, error);
      const why = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: why
          ? t(`docs.errors.${why}`, {
              ...refusalData(error),
              defaultValue: t('recordPage.duplicateFailed'),
            })
          : t('recordPage.duplicateFailed'),
      });
    }
  }

  // Frappe's Amend (form.js amend_doc): opens a new form that copies the cancelled document and saves nothing. The amendment exists
  // when that form is saved (`amended_from` is set, the name takes -1); closing the form leaves nothing behind.
  function amend(): void {
    // Types without a registered create entry (payments, closings…) keep their create page beside the list: `<list>/new`.
    const path =
      amendPath ??
      createPath(type) ??
      (list ? `${list.to.split('?')[0]}/new` : undefined);
    if (!path) {
      toaster.show({ type: 'error', title: t('recordPage.amendFailed') });
      return;
    }
    void navigate(`${path}?${new URLSearchParams({ amend: recordId })}`);
  }

  async function remove(): Promise<void> {
    setDeleting(true);
    try {
      const path = recordPath(type, recordId);
      const removed = await removeSubmission.run({ path }, (key, signal) =>
        api
          .request({
            path,
            method: 'DELETE',
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!removed) return;
      // Before the announcement: the reads this record page made are not made again for a record that no longer exists.
      markRecordGone(path);
      announceDataChange({ scopes: [`documents/${type}`] });
      toaster.show({ type: 'success', title: t('recordPage.deleted') });
      leave.allow();
      if (origin) void goOrigin(origin);
      else void navigate(list?.to ?? '/');
    } catch (error) {
      settleSubmission(removeSubmission, error);
      const why = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: why
          ? t(`docs.errors.${why}`, {
              ...refusalData(error),
              defaultValue: t('recordPage.deleteFailed'),
            })
          : t('recordPage.deleteFailed'),
      });
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  function copyLink(): void {
    void copyText(window.location.href).then((copied) =>
      toaster.show(
        copied
          ? { type: 'success', title: t('recordPage.actions.linkCopied') }
          : { type: 'error', title: t('recordPage.actions.copyFailed') },
      ),
    );
  }

  // A saved draft in the short edition looks and ends as a new one does (`DraftFootContext`): the steps leave the
  // head for one foot. A document sent back is being written again, so it is framed the same way.
  const draftFoot =
    shortEdition &&
    isDocument &&
    (data.record.status === 'draft' || data.record.status === 'returned') &&
    !shortView;
  // "Gửi" on a draft with changes saves them and sends, in one press.
  const footSend = draftStep?.canSubmit
    ? {
        label: draftStep.label,
        onSelect: dirty
          ? () =>
              // One press saves then sends; a second one while it runs does nothing.
              void sendOnce.run(async () => {
                if (await save(true)) await draftStep.sendSaved();
              })
          : draftStep.send,
        disabled: draftStep.busy || saving || sendOnce.running,
      }
    : undefined;
  const draftContext = draftFoot
    ? {
        root: pageNode,
        node: footNode,
        dirty: Boolean(dirty),
        send: footSend,
        register: registerBar,
        afterPress,
      }
    : null;

  const round = road?.rounds[0];
  const activeLevel =
    round?.status === 'running'
      ? round.levels.find((level) => round.active.includes(level.index))
      : undefined;
  const holder = activeLevel ? levelWaiting(activeLevel) : '';
  const waitingFor = taskDetail
    ? t('recordPage.waitingYou')
    : holder
      ? t('recordPage.waitingFor', { name: holder })
      : '';

  // The main action (record-page.md): an approver decides; unsaved changes save; else the process's next step.
  const approver = Boolean(taskDetail);
  let primary: ReactNode = null;
  if (draftFoot && !approver) primary = null;
  else if (approver && taskDetail)
    primary =
      phone && !shortView ? null : (
        <ApprovalDecisionBar
          key={taskDetail.taskId}
          task={taskDetail}
          // On a phone's view screen the two buttons are the foot of the page (dv-q4).
          variant={phone ? 'foot' : 'compact'}
          direct={shortView}
          onDecided={changed}
        />
      );
  else if (saveInHeader && editable && dirty && onSave)
    primary = (
      <Button
        onClick={() => void save()}
        disabled={saving}
        data-slot='record-save'
      >
        <Save aria-hidden />
        {t('recordPage.save')}
      </Button>
    );
  else if (copyable && data.permissions.amend)
    // toolbar.js:860: a cancelled document's main button is Amend.
    primary = (
      <Button data-slot='record-amend' onClick={amend}>
        <Pencil aria-hidden />
        {t('recordPage.amend')}
      </Button>
    );
  // `ApprovalSubmitActions` draws nothing when the process offers no send or withdraw step (an approved document), so the head
  // must not count it as an action: otherwise "…" stays alone on a row of its own (the same test as `useSubmitStep`).
  else if (
    isDocument &&
    process &&
    process.transitions.some(
      (item) =>
        (item.name === 'submit' &&
          (item.allowed ||
            (submitGate !== undefined &&
              item.permitted &&
              item.blockers.length > 0))) ||
        (item.name === 'withdraw' && item.allowed),
    ) &&
    !((submitInBar || (submitInBarOnPhone && phone)) && editable)
  )
    primary = (
      <ApprovalSubmitActions
        type={type}
        recordId={recordId}
        onChanged={reload}
        key={refreshKey}
        gate={submitGate}
      />
    );

  const typeItems = menuItems?.(data) ?? [];
  // A phone's action row is one row: the main step, one beside it, "…" for the rest.
  // The view of a short form on a phone has one button, at the foot: every other step and "In" are in "…".
  const viewPhone = shortView && phone;
  const compact = (fillActionsOnPhone && narrowHead) || viewPhone;
  const steps = stateSteps?.(context) ?? [];
  const drawnSteps = compact ? steps.slice(viewPhone ? -1 : -2) : steps;
  const foldedSteps = steps.slice(0, steps.length - drawnSteps.length);
  const printLeads =
    printPrimary &&
    Boolean(headerPrintLabel) &&
    isDocument &&
    print.can &&
    !compact &&
    !primary;
  // A view's foot bar on a phone: one quieter button beside the main one ("Tạo", else the step beside, else "In").
  const [viewSteps, setViewSteps] = useState<HTMLDivElement | null>(null);
  const [viewTotal, setViewTotal] = useState<HTMLDivElement | null>(null);
  const [viewButtons, setViewButtons] = useState<HTMLDivElement | null>(null);
  // A paper not in effect yet (or cancelled) has no chain to show progress of.
  const viewQuiet = (
    ['draft', 'review', 'returned', 'cancelled'] as unknown[]
  ).includes(data.record.status);
  const viewSlots = useMemo(
    () => ({
      steps: viewPhone ? viewSteps : null,
      total: viewPhone ? viewTotal : null,
      buttons: viewPhone ? viewButtons : null,
      quiet: viewQuiet,
    }),
    [viewPhone, viewSteps, viewTotal, viewButtons, viewQuiet],
  );
  const stateNode = stateSteps
    ? drawnSteps.length
      ? drawnSteps.map(({ key, label, icon: Icon, onSelect, ...rest }) => (
          <Button
            key={key}
            type='button'
            size={shortView ? 'default' : 'sm'}
            variant={
              !printLeads && !rest.quiet && key === steps.at(-1)?.key
                ? 'default'
                : 'outline'
            }
            className='pointer-coarse:h-11'
            disabled={rest.disabled}
            title={rest.title}
            onClick={onSelect}
          >
            {Icon ? <Icon data-icon='inline-start' /> : null}
            {label}
          </Button>
        ))
      : null
    : stateActions?.(context, { narrowHead });
  const waiting =
    Boolean(quietWithoutStep) &&
    viewPhone &&
    Boolean(stateSteps) &&
    !steps.length;
  // An approver's foot is Trả lại and Duyệt; In goes to the ⋯ menu.
  const footPrint =
    viewPhone &&
    isDocument &&
    print.can &&
    (creates.length === 0 || waiting) &&
    !approver &&
    !ownsFoot?.(context);
  const printInMenu =
    (viewPhone && !footPrint) || (!viewPhone && compact && Boolean(stateNode));
  const [changingOwner, setChangingOwner] = useState(false);
  const mayChangeOwner =
    shortEdition &&
    (!blocks || blocks.includes('owner')) &&
    data.permissions.changeOwner &&
    !(
      isStatus(data.record.status) &&
      FINISHED_STATUSES.includes(data.record.status)
    );
  const startPrint = (): void => {
    const number = documentNumber(data.record.number, recordId);
    print.start(
      { kind: 'document', type, ids: [recordId], fileName: number },
      number,
    );
  };
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant='outline'
            size='icon'
            aria-label={t('recordPage.more')}
            // Alone on a phone's action row it stays a square: only a main action fills the row.
            data-record-more
            className='pointer-coarse:size-11'
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-auto min-w-48'>
        {foldedSteps.map(({ key, label, icon: Icon, onSelect, disabled }) => (
          <DropdownMenuItem key={key} onClick={onSelect} disabled={disabled}>
            {Icon ? <Icon /> : null}
            {label}
          </DropdownMenuItem>
        ))}
        {phone && (!viewPhone || waiting)
          ? creates.map((item) => (
              <DropdownMenuItem
                key={`create-${item.key}`}
                {...(item.to
                  ? { render: <Link to={item.to} /> }
                  : { onClick: item.onSelect })}
              >
                <Plus />
                {t('recordPage.createNamed', { type: item.label })}
              </DropdownMenuItem>
            ))
          : null}
        {narrowHead && neighbours.previous ? (
          <DropdownMenuItem
            data-slot='record-previous'
            render={<Link to={recordHref(neighbours.previous)} />}
          >
            <ChevronLeft />
            {t('doc.frame.previous')}
          </DropdownMenuItem>
        ) : null}
        {narrowHead && neighbours.next ? (
          <DropdownMenuItem
            data-slot='record-next'
            render={<Link to={recordHref(neighbours.next)} />}
          >
            <ChevronRight />
            {t('doc.frame.next')}
          </DropdownMenuItem>
        ) : null}
        {isDocument &&
        print.can &&
        !footPrint &&
        (!headerPrintLabel || printInMenu) ? (
          <DropdownMenuItem data-slot='record-print' onClick={startPrint}>
            <Printer />
            {headerPrintLabel ?? t('print.button')}
          </DropdownMenuItem>
        ) : null}
        {copyable && data.permissions.duplicate ? (
          <DropdownMenuItem onClick={() => void duplicate()}>
            <Copy />
            {t('docs.actions.duplicate')}
          </DropdownMenuItem>
        ) : null}
        {mayChangeOwner ? (
          <DropdownMenuItem
            data-slot='record-owner-change'
            onClick={() => setChangingOwner(true)}
          >
            <UserRoundPen />
            {t('ownerTransfer.title')}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={copyLink}>
          <Link2 />
          {t('recordPage.actions.copyLink')}
        </DropdownMenuItem>
        {menuSteps.map((item) => {
          const again =
            item.name === 'resume' && AGAIN_TYPES.includes(type)
              ? `recordPage.again.${type}.${record.status === 'closed' ? 'closed' : 'paused'}`
              : undefined;
          const label = again
            ? t(`${again}.label`)
            : t(`docs.actions.${item.name}`, {
                defaultValue: item.title ?? item.name,
              });
          return (
            <DropdownMenuItem
              key={item.name}
              onClick={() => {
                if (takeStep?.(item.name, data)) return;
                setStep({
                  name: item.name,
                  label,
                  required: MENU_STEPS[item.name].required,
                  ...(again
                    ? {
                        title: `${label} ${defaultTitle(record)}`,
                        text: t(`${again}.text`),
                      }
                    : {}),
                });
              }}
            >
              {label}
            </DropdownMenuItem>
          );
        })}
        {canCancel ? (
          <DropdownMenuItem
            onClick={() => {
              if (takeStep?.('cancel', data)) return;
              setStep({
                name: 'cancel',
                label: t('docs.actions.cancel'),
                required: false,
              });
            }}
          >
            <XCircle />
            {t('docs.actions.cancel')}
          </DropdownMenuItem>
        ) : null}
        {typeItems.map((item) => {
          const Icon = item.icon;
          return (
            <Fragment key={item.key}>
              {item.separatorBefore ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                onClick={item.onSelect}
                disabled={item.disabled}
              >
                {Icon ? <Icon /> : null}
                {item.description ? (
                  <span className='flex flex-col'>
                    {item.label}
                    <span className='text-xs font-normal whitespace-normal text-muted-foreground'>
                      {item.description}
                    </span>
                  </span>
                ) : (
                  item.label
                )}
              </DropdownMenuItem>
            </Fragment>
          );
        })}
        {canDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant='destructive'
              disabled={Boolean(deleteBlocked?.(data))}
              onClick={() =>
                onDelete ? onDelete(data) : setConfirmDelete(true)
              }
            >
              <Trash2 />
              {deleteBlocked?.(data) ? (
                <span className='flex flex-col'>
                  {t('docs.actions.delete')}
                  <span className='text-xs font-normal whitespace-normal text-muted-foreground'>
                    {deleteBlocked(data)}
                  </span>
                </span>
              ) : (
                t('docs.actions.delete')
              )}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const headerPrint =
    headerPrintLabel &&
    isDocument &&
    print.can &&
    !printInMenu &&
    !viewPhone ? (
      <Button
        type='button'
        variant={printLeads ? 'default' : 'outline'}
        className='pointer-coarse:h-11'
        data-slot='record-print-button'
        onClick={startPrint}
      >
        <Printer aria-hidden />
        {headerPrintLabel}
      </Button>
    ) : null;

  // A phone's head keeps its controls on the title's row (rule 36): when the actions are only "…", it sits beside the close
  // button instead of alone on a row of its own; with anything else (edit, the main action) the row below stays as before.
  const rowHasMore =
    Boolean(primary) ||
    Boolean(stateNode) ||
    Boolean(headerPrint) ||
    (creates.length > 0 && !phone) ||
    (!narrowHead && Boolean(neighbours.previous || neighbours.next));
  // A button of the row that a stylesheet hides at this width (the stock entry's "In phiếu" is `max-lg:hidden`) is still in the
  // tree, so `rowHasMore` cannot tell: the head measures its actions row and, when "…" is all that shows, puts it beside the close
  // button instead of alone on a row of its own, empty at its start (owner 2026-12-20, stock entry at 390).
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const [moreAlone, setMoreAlone] = useState(false);
  // After every draw on purpose: what the row holds is measured from the DOM, and the set is a no-op when unchanged.
  useMeasureAfterLayout(actionsRef, () => {
    const row = actionsRef.current;
    if (!row) return;
    const shows = (node: Element): boolean =>
      node instanceof HTMLElement &&
      (getComputedStyle(node).display === 'contents'
        ? [...node.children].some(shows)
        : node.offsetWidth > 0 && node.offsetHeight > 0);
    const alone = ![...row.children].some(
      (child) => !child.matches('[data-record-more]') && shows(child),
    );
    setMoreAlone((was) => (was === alone ? was : alone));
  });
  // A screen with a column of its own keeps its few buttons on the name's row on a phone too (two lines of head).
  const menuBesideClose =
    (!rowHasMore || moreAlone || (leftColumn !== undefined && narrowHead)) &&
    (drawerStart || closeOnly);
  // From 36rem the actions share the title's row. A tablet's drawer (about 40rem) cannot hold three buttons beside the number and
  // its chip: the actions wrap into a column and squeeze the title, which drops its chip under the number (rule 36, seen 20/12/2026
  // on purchase orders, inquiries and supplier quotes at 768). When the actions wrap, they take the row below the title instead;
  // they go back beside it once the head is 10rem wider than when it stacked.
  const headerRef = useRef<HTMLElement | null>(null);
  const [stacked, setStacked] = useState(false);
  const stackedAt = useRef(0);
  useLayoutEffect(() => {
    const head = headerRef.current;
    const row = actionsRef.current;
    if (!head || !row) return;
    const measure = (): void => {
      const width = head.clientWidth;
      if (stacked) {
        if (width > stackedAt.current + 160) setStacked(false);
        return;
      }
      let first = Infinity;
      let last = -Infinity;
      row.querySelectorAll('a, button').forEach((node) => {
        const box = node.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) return;
        const middle = (box.top + box.bottom) / 2;
        first = Math.min(first, middle);
        last = Math.max(last, middle);
      });
      // The chip dropped under the number: the title column was squeezed by the actions although they fit on one line.
      const title = head.querySelector('h1');
      const chip = head.querySelector('[data-slot=badge]');
      const chipDropped =
        title && chip
          ? chip.getBoundingClientRect().top -
              title.getBoundingClientRect().top >
            title.getBoundingClientRect().height
          : false;
      // Buttons of one row differ by a few pixels in height; a second line is a button's height lower.
      if (last - first > 16 || chipDropped) {
        stackedAt.current = width;
        setStacked(true);
      }
    };
    if (typeof ResizeObserver === 'undefined') return measure();
    const watch = new ResizeObserver(measure);
    watch.observe(head);
    return () => watch.disconnect();
  }, [stacked]);
  const header = (
    <header
      ref={headerRef}
      data-slot='record-header'
      className={cn(
        // Under 42rem the gaps narrow: at a tablet's drawer a long status chip otherwise drops under the number (rule 36).
        'grid gap-x-3 gap-y-2 px-4 pt-3 pb-2 @max-[42rem]/record:gap-x-2 @xl/record:px-6',
        drawerStart
          ? // In a drawer at a phone's width the first row holds the expand button, the title and the close button, and the
            // actions (edit, the main action, "…") take the row below (owner's review 2026-11-29: the old layout let the main
            // action push "…" and × to a third row at 390). From 36rem it is one row again: the number keeps 13rem so it never
            // runs under the buttons (HDB-2026-00004 at 24px is about 12rem), and the close button is the last column.
            menuBesideClose
            ? 'grid-cols-[auto_minmax(0,1fr)_auto_auto] @xl/record:grid-cols-[auto_auto_minmax(13rem,1fr)_auto_auto]'
            : 'grid-cols-[auto_minmax(0,1fr)_auto] @xl/record:grid-cols-[auto_auto_minmax(13rem,1fr)_auto_auto]'
          : closeOnly
            ? // A drawer on a phone has no expand button: the first row is the title and the close button, the actions take the
              // row below (U-B20-2: the actions used to share the title's row and wrapped into a column beside it).
              menuBesideClose
              ? 'grid-cols-[minmax(0,1fr)_auto_auto] @xl/record:grid-cols-[auto_minmax(13rem,1fr)_auto]'
              : 'grid-cols-[minmax(0,1fr)_auto] @xl/record:grid-cols-[auto_minmax(13rem,1fr)_auto]'
            : 'grid-cols-[minmax(11rem,1fr)_minmax(0,auto)] @xl/record:grid-cols-[auto_minmax(13rem,1fr)_auto]',
      )}
    >
      {drawerStart ? (
        <div className='col-start-1 row-start-1 self-start'>{drawerStart}</div>
      ) : null}
      {/* A page that gives its own tone (the stock entry: green in, orange out, teal transfer) skips the subsystem's tone of HeadTile. */}
      {toneOverride && !shortView && !draftFoot ? (
        <IconTile
          icon={icon ?? FileText}
          tone={tone}
          size={40}
          className='row-span-1 @max-[42rem]/record:hidden'
        />
      ) : (
        <HeadTile
          icon={icon ?? FileText}
          tone={tone}
          size={40}
          className={cn(
            'row-span-1',
            // A short view keeps its tile on a tablet's drawer (640px); only a phone drops it.
            shortView
              ? '@max-[36rem]/record:hidden'
              : '@max-[42rem]/record:hidden',
            leftColumn && 'self-center',
          )}
        />
      )}
      <div
        className={cn(
          'min-w-0',
          drawerStart
            ? 'col-start-2 row-start-1 @xl/record:col-start-3'
            : '@xl/record:col-start-2',
        )}
      >
        {/* A screen with a column of its own (the item's, mock mau-xem-mat-hang) heads itself in one line: name, code, state. */}
        <p
          className={cn(
            'text-xs text-muted-foreground',
            (leftColumn || draftFoot) && 'hidden',
          )}
        >
          {list && !origin ? (
            <Link
              to={list.to}
              // Under a finger the link itself is 44px tall (padding paid back by a negative margin, so the header does not grow).
              className='hover:text-foreground hover:underline underline-offset-4 pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:min-w-11 pointer-coarse:py-3.5'
            >
              {t(
                (typeof typeLabel === 'function'
                  ? typeLabel(data)
                  : typeLabel) ?? data.type.title,
                {
                  defaultValue: list.label,
                },
              )}
            </Link>
          ) : (
            t(
              (typeof typeLabel === 'function' ? typeLabel(data) : typeLabel) ??
                data.type.title,
            )
          )}
          {codeOf?.(data) ? (
            <span data-slot='record-code' className='ml-1.5 tabular-nums'>
              {codeOf(data)}
            </span>
          ) : null}
        </p>
        <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
          {/* The title and its chips flow as one run of text: a title on several lines keeps the chip after its last word (rule 36). */}
          <div className='min-w-0'>
            {(() => {
              const cut =
                typeof title === 'string' ? title.search(/\s\S+$/u) : -1;
              const oneWord = typeof title === 'string' && cut < 0;
              const chips = (
                // After a number the space stands after each thing, so a chip that moves to the next line stands flush left.
                <span
                  className={cn(
                    'contents [&>*]:align-middle',
                    oneWord ? '[&>*]:mr-2' : '[&>*]:ml-2',
                  )}
                >
                  {shortView || draftFoot ? (
                    <span
                      data-slot='record-type-word'
                      className='text-13 font-normal text-muted-foreground'
                    >
                      {t(
                        (typeof typeLabel === 'function'
                          ? typeLabel(data)
                          : typeLabel) ?? data.type.title,
                      )}
                    </span>
                  ) : null}
                  {leftColumn && codeOf?.(data) ? (
                    <span
                      data-slot='record-code-inline'
                      className='text-base font-normal text-muted-foreground tabular-nums'
                    >
                      {codeOf(data)}
                    </span>
                  ) : null}
                  <WaitingForContext.Provider
                    value={shortView ? waitingFor : ''}
                  >
                    {context.singleStatus ? null : (
                      <StatusPath
                        status={status}
                        process={process}
                        plain={
                          draftFoot || (shortEdition && PLAIN_STATUS.has(type))
                        }
                      />
                    )}
                    {context.badges}
                  </WaitingForContext.Provider>
                </span>
              );
              const headClass = cn(
                'min-w-0 inline font-heading text-20 font-bold break-words',
                // A number such as HDB-2026-00003 is one word: never broken at its hyphens. A long word (a stored id of 40
                // characters) is not a number: it may break anywhere, or it runs under the close button (390, rule 36).
                oneWord
                  ? title.length <= 24
                    ? 'mr-2 whitespace-nowrap'
                    : 'mr-2 [overflow-wrap:anywhere]'
                  : null,
              );
              // A name of several words keeps its chips glued to the last word: when the line is full the last word moves down with
              // the chips (a word joiner glues them), so the chip stands on the last line of the name and never on a row of its own (rule 36).
              return typeof title === 'string' && cut >= 0 ? (
                <h1 className={headClass}>
                  {title}
                  {/* U+2060 forbids a break between the last word and the first chip. */}
                  {'\u2060'}
                  {chips}
                </h1>
              ) : (
                <>
                  <h1 className={headClass}>{title}</h1>
                  {chips}
                </>
              );
            })()}
          </div>
          {bandSummary && bandOut ? (
            <SummaryLine items={bandSummary} onClick={scrollToTop} />
          ) : null}
          {data.amendment?.from || data.amendment?.to ? (
            <span
              data-slot='record-amendment'
              className='flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground'
            >
              {data.amendment.from ? (
                <span>
                  {t('recordPage.amendedFrom')}{' '}
                  <Link
                    to={recordHref(data.amendment.from.id)}
                    className='tabular-nums underline underline-offset-4 hover:text-foreground'
                  >
                    {data.amendment.from.number}
                  </Link>
                </span>
              ) : null}
              {data.amendment.to ? (
                <span>
                  {t('recordPage.amendedAs')}{' '}
                  <Link
                    to={recordHref(data.amendment.to.id)}
                    className='tabular-nums underline underline-offset-4 hover:text-foreground'
                  >
                    {data.amendment.to.number}
                  </Link>
                </span>
              ) : null}
            </span>
          ) : null}
          {saveInHeader && dirty && editable ? (
            <StatusBadge tone='warning' size='sm' data-slot='record-unsaved'>
              {t('recordPage.unsaved')}
            </StatusBadge>
          ) : null}
        </div>
      </div>
      <div
        ref={actionsRef}
        data-slot='record-header-actions'
        className={cn(
          'flex flex-wrap items-center justify-end gap-2 self-start',
          // In a drawer on a phone: the row under the title, the whole width. From 36rem: the column before the close button.
          drawerStart &&
            (menuBesideClose
              ? 'col-start-3 row-start-1 @xl/record:col-start-4'
              : stacked
                ? 'col-span-full row-start-2'
                : 'col-span-full row-start-2 @xl/record:col-span-1 @xl/record:col-start-4 @xl/record:row-start-1'),
          closeOnly &&
            (menuBesideClose
              ? '@max-xl/record:col-start-2 @max-xl/record:row-start-1'
              : stacked
                ? 'col-span-full row-start-2'
                : '@max-xl/record:col-span-full @max-xl/record:row-start-2'),
          fillActionsOnPhone &&
            !menuBesideClose &&
            '@max-xl/record:justify-start @max-xl/record:[&>:last-child:not([data-record-more])]:flex-1 @max-xl/record:[&>:last-child:not([data-record-more])]:min-w-max! @max-xl/record:[&>:last-child:not([data-record-more])]:justify-center @max-xl/record:[&>:last-child_button]:w-full',
        )}
      >
        <span className='contents @max-xl/record:hidden'>
          {secondaryActions?.(context)}
        </span>
        {creates.length && !phone ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant='outline' className='pointer-coarse:h-11' />
              }
            >
              <Plus aria-hidden />
              {t('recordPage.create')}
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-auto min-w-44'>
              {creates.map((item) => (
                <DropdownMenuItem
                  key={item.key}
                  {...(item.to
                    ? { render: <Link to={item.to} /> }
                    : { onClick: item.onSelect })}
                >
                  <CreateWords item={item} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {!narrowHead && (neighbours.previous || neighbours.next) ? (
          <span className='flex items-center gap-1'>
            <Button
              variant='outline'
              size='icon'
              aria-label={t('recordPage.previous')}
              title={t('recordPage.previous')}
              disabled={!neighbours.previous}
              render={
                neighbours.previous ? (
                  <Link to={recordHref(neighbours.previous)} />
                ) : undefined
              }
              nativeButton={!neighbours.previous}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant='outline'
              size='icon'
              aria-label={t('recordPage.next')}
              title={t('recordPage.next')}
              disabled={!neighbours.next}
              render={
                neighbours.next ? (
                  <Link to={recordHref(neighbours.next)} />
                ) : undefined
              }
              nativeButton={!neighbours.next}
            >
              <ChevronRight />
            </Button>
          </span>
        ) : null}
        {stateActionsLast || viewPhone ? null : stateNode}
        {menu}
        {print.dialog}
        {changingOwner ? (
          <OwnerPopover
            type={type}
            record={{
              id: recordId,
              code: recordCode(data.record),
              name: recordName(data.record),
              ownerId:
                typeof data.record.ownerId === 'string' &&
                data.record.ownerId !== 'system'
                  ? data.record.ownerId
                  : null,
            }}
            // The box opens under the "…" button the item was chosen from.
            anchor={document.querySelector<HTMLElement>('[data-record-more]')}
            onClose={() => setChangingOwner(false)}
            onDone={reload}
          />
        ) : null}
        {headerPrint}
        {stateActionsLast && !viewPhone ? stateNode : null}
        {viewPhone ? null : primary}
      </div>
      {purposeOf?.(data) ? (
        <p
          data-slot='record-purpose'
          className='col-span-full min-w-0 text-15 break-words text-muted-foreground'
        >
          {purposeOf(data)}
        </p>
      ) : null}
      {drawerHead?.end ? (
        <div
          data-slot='record-header-close'
          className={cn(
            'col-start-3 row-start-1 self-start @xl/record:col-start-5',
            menuBesideClose && drawerStart && 'col-start-4',
            closeOnly &&
              (menuBesideClose
                ? '@max-xl/record:col-start-3'
                : '@max-xl/record:col-start-2'),
          )}
        >
          {drawerHead.end}
        </div>
      ) : null}
    </header>
  );

  // A document frame that owns the property column (`propertyColumn`) has its parts drawn into the page's slots; the
  // page moves the summary and the rest of the column when its width crosses 64rem (rule 34).
  const slotted = documentFrame && propertyColumn;
  const pane = activeTab !== LOG_TAB && activeTab !== COMMENTS_TAB;
  const lead = peopleLead?.(data) ?? null;
  // Nothing to say in a short form: no group, and no rule or padding around an empty one.
  const people =
    shortEdition && !lead ? null : (
      <RecordPeopleGroup
        assignments={!blocks || blocks.includes('assignments')}
        lead={lead}
      />
    );
  const failedLabel = (tab: RecordTab): ReactNode =>
    failedTabs.includes(tab.value) ? (
      <>
        {tab.label}
        <span
          aria-hidden
          data-slot='record-tab-error'
          className='size-2 rounded-full bg-destructive'
        />
        <span className='sr-only'>{t('recordPage.tabHasError')}</span>
      </>
    ) : (
      tab.label
    );
  const strip = bareTabs ? null : (
    // A slotted page's tabs start where its slots start (px-4, px-6 from 36rem): the band, the facts line, the tabs and the body share one
    // left margin (UI review 2026-12-07, point 1). The other record pages keep their narrower strip.
    <div className={slotted ? 'px-4 @xl/record:px-6' : 'px-2 @xl/record:px-4'}>
      <RecordTabStrip
        label={t('recordPage.tabs')}
        value={activeTab}
        tabs={tabs.map((tab) => ({
          value: tab.value,
          label: failedLabel(tab),
          count: tab.count,
        }))}
      />
    </div>
  );
  const slotBox = '@container/doc min-w-0 px-4 empty:hidden @xl/record:px-6';

  return (
    <RecordSummaryContext.Provider value={setBandSummary}>
      <RecordSlotsContext.Provider value={slotted ? slots : null}>
        <OnRecordPageContext.Provider value={slotted}>
          <RecordPeopleContext.Provider
            value={documentFrame && !slotted && pane ? people : null}
          >
            <ViewSlotsContext.Provider value={viewSlots}>
              <RecordPageContext.Provider value={context}>
                <DraftFootContext.Provider value={draftContext}>
                  <div
                    ref={attachPage}
                    data-record-draft={draftFoot || undefined}
                    data-slot='record-page'
                    data-short-form={shortView ? 'view' : undefined}
                    data-wide={wide || undefined}
                    data-frame={documentFrame ? 'document' : undefined}
                    data-property-column={slotted || undefined}
                    // Laid out by its own width (drawer.md, "Chứng từ và danh mục" item 2): in a narrow drawer on a wide screen the
                    // header is the phone's, and dragging the drawer wider brings back the desktop one.
                    className='@container/record min-h-full'
                  >
                    <LineMarksContext.Provider value={marks}>
                      <Tabs
                        value={activeTab}
                        onValueChange={(value) => showTab(String(value))}
                        // The bar stands at the pane's foot on every screen (wave 2c): the tabs are at least as tall as the scrolling
                        // pane and the bar takes the leftover room (`mt-auto`), so a short record does not leave it mid-screen.
                        // `gap-0`: the head, the band, the strip, the body and the bar are separate children now, and the tabs' own
                        // `gap-2` would add 8px at each join (the band alone was 16px taller).
                        className={
                          slotted || foot || leftColumn
                            ? 'min-h-[var(--record-viewport-height,100dvh)] gap-0'
                            : 'gap-0'
                        }
                      >
                        {/* Tall body (record-layout.md rule 38): the whole record scrolls as one page. Only the head row and the tab strip
                  stay (`sticky`, the strip under the head); the band above the tabs, the summary groups (narrow) and every
                  other part scroll away and come back at the top. */}
                        <div
                          ref={attachSticky}
                          data-slot='record-sticky'
                          className='sticky top-0 z-20 bg-background'
                        >
                          {header}
                        </div>
                        {slotted && wideFrame ? (
                          <div
                            ref={setAboveNode}
                            data-slot='record-above'
                            className={slotBox}
                          />
                        ) : null}
                        {slotted && !wideFrame ? (
                          <>
                            <div
                              ref={setAboveNode}
                              data-slot='record-above'
                              className={slotBox}
                            />
                            <div
                              ref={setSummaryNode}
                              data-slot='record-summary'
                              className={cn(slotBox, 'py-3')}
                            />
                          </>
                        ) : null}
                        {above?.(context)}
                        <div
                          data-short-columns={shortView || undefined}
                          className={
                            // `doc` here: the frame's table and "Thông tin khác" styles read the width of the whole view.
                            shortView
                              ? '@container/doc'
                              : leftColumn
                                ? 'grid flex-1 content-start @min-[48rem]/record:grid-cols-[20rem_minmax(0,1fr)] @min-[48rem]/record:content-stretch @min-[64rem]/record:grid-cols-[23.25rem_minmax(0,1fr)]'
                                : 'contents'
                          }
                        >
                          {leftColumn ? (
                            <aside
                              data-slot='record-left'
                              data-short-left={shortView || undefined}
                              className={
                                shortView
                                  ? undefined
                                  : 'min-w-0 border-b bg-muted/40 p-4 @min-[48rem]/record:border-r @min-[48rem]/record:border-b-0 @min-[64rem]/record:p-5'
                              }
                            >
                              {leftColumn(context)}
                            </aside>
                          ) : null}
                          {viewPhone ? (
                            <div ref={setViewSteps} data-view-steps />
                          ) : null}
                          <div
                            data-short-right={shortView || undefined}
                            className={
                              shortView
                                ? undefined
                                : leftColumn
                                  ? 'min-w-0'
                                  : 'contents'
                            }
                          >
                            <div
                              ref={attachStrip}
                              data-slot='record-strip'
                              className={cn(
                                'sticky top-(--record-head-height,0px) z-20 bg-background',
                                leftColumn &&
                                  '@min-[48rem]/record:px-2 @min-[48rem]/record:pt-2 [&_[data-slot=tabs-trigger]]:font-semibold [&_[data-slot=tabs-trigger]]:after:bg-primary! [&_[role=tab]]:text-[15px] [&_[role=tablist]]:gap-4 @min-[64rem]/record:[&_[role=tablist]]:gap-7',
                              )}
                            >
                              {strip}
                            </div>
                            {/* Two columns side by side (the side column, or the property column from 64rem): this body is as tall as the
              room under the sticky head and above the bar, and each column scrolls on its own, so the head, the tabs and
              the bar stay (docs "Hai cột cuộn riêng", components.md). A landscape phone (under 35rem tall) and one column
              stay one scroll, as before. */}
                            <div
                              data-slot='record-body'
                              className={cn(
                                'grid',
                                // 288px while the page is 48-60rem wide, 320px from 60rem (record-side.md).
                                columns &&
                                  'grid-cols-[minmax(0,1fr)_18rem] @min-[60rem]/record:grid-cols-[minmax(0,1fr)_20rem] @min-[80rem]/record:grid-cols-[minmax(0,1fr)_22rem]',
                                // The body is as tall as its content, at least the room under the sticky head and above the bar; the page scrolls
                                // it (rule 38). The columns beside it are `sticky` and scroll on their own (rule 10).
                                (wide || (documentFrame && !slotted)) &&
                                  'min-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px))]',
                                slotted &&
                                  '@min-[64rem]/record:[&:not(:has([data-slot=record-summary]:not(:empty),[data-slot=record-properties]:not(:empty)))]:grid-cols-[minmax(0,1fr)] @min-[64rem]/record:grid-cols-[minmax(0,1fr)_20rem] @min-[80rem]/record:grid-cols-[minmax(0,1fr)_22rem] @min-[64rem]/record:min-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-var(--record-bar-height,0px))]',
                                // A short draft's line table takes the whole width; the column beside it moves under it (chủ dự án 2026-12-22).
                                slotted &&
                                  '[&:has([data-line-columns])]:content-start [&:has([data-line-columns])]:grid-cols-[minmax(0,1fr)]!',
                              )}
                            >
                              <div
                                data-slot='record-main'
                                className={cn(
                                  'grid min-w-0 content-start',
                                  documentFrame
                                    ? 'gap-4'
                                    : 'gap-6 p-4 @xl/record:p-6',
                                  // A document frame's body is a column of the strips and the tab: the frame's tab takes what they leave. It no
                                  // longer scrolls on its own: the page does (rule 38).
                                  documentFrame &&
                                    '@min-[64rem]/record:flex @min-[64rem]/record:flex-col',
                                )}
                              >
                                {handed &&
                                unplaced &&
                                (data.record as Record<string, unknown>)
                                  .status === 'draft' ? (
                                  <div
                                    className={
                                      documentFrame
                                        ? 'px-4 pt-4 @xl/record:px-6'
                                        : 'contents'
                                    }
                                  >
                                    <RefusedStrip
                                      kind={handed.kind}
                                      message={handed.message}
                                    />
                                  </div>
                                ) : null}
                                {taskDetail && !(phone && !viewPhone) ? (
                                  <div className='px-4 pt-4 empty:hidden @xl/record:px-6'>
                                    <DecideRefusedStrip
                                      taskId={taskDetail.taskId}
                                    />
                                  </div>
                                ) : null}
                                {data.type.queuesInBackground ? (
                                  // `show_submission_queue_banner`: the strip of a submit or cancel that waits in the queue or failed.
                                  // A document's frame draws its own gutters, so the strip takes the frame's own (it was flush with the drawer's edges).
                                  <div
                                    className={
                                      documentFrame
                                        ? 'px-4 pt-4 empty:hidden @xl/record:px-6'
                                        : 'contents'
                                    }
                                  >
                                    <SubmissionQueueBanner
                                      type={type}
                                      recordId={recordId}
                                      onEnded={changed}
                                    />
                                  </div>
                                ) : null}
                                {isDocument &&
                                !editable &&
                                data.permissions.update &&
                                status === 'review' ? (
                                  <p
                                    data-slot='record-read-only'
                                    className='flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground'
                                  >
                                    <Lock
                                      className='size-4 shrink-0'
                                      aria-hidden
                                    />
                                    {t('recordPage.readOnlyReview')}
                                  </p>
                                ) : null}
                                {taskDetail && phone && !viewPhone ? (
                                  // On a phone the decision is a bar at the bottom, where the thumb reaches it.
                                  <ApprovalDecisionBar
                                    key={taskDetail.taskId}
                                    task={taskDetail}
                                    sticky
                                    onDecided={changed}
                                  />
                                ) : null}
                                {road && activeTab === tabs[0]?.value ? (
                                  <div className='grid gap-3 px-4 pt-4 empty:hidden @xl/record:px-6'>
                                    <RoadStrip road={road} />
                                    <ReturnedBanner
                                      road={road}
                                      type={type}
                                      recordId={recordId}
                                    />
                                  </div>
                                ) : null}
                                {tabs.map((tab) => (
                                  <TabsContent
                                    key={tab.value}
                                    value={tab.value}
                                    keepMounted
                                    className={cn(
                                      'min-w-0',
                                      // The tab that holds the document frame fills the body under the strips (the frame bounds its columns by it).
                                      documentFrame &&
                                        !slotted &&
                                        '@min-[64rem]/record:[&:has([data-slot=document-frame])]:min-h-0 @min-[64rem]/record:[&:has([data-slot=document-frame])]:flex-1 [@media(max-height:35rem)]:@min-[64rem]/record:[&:has([data-slot=document-frame])]:flex-none',
                                      // The frame pads its own tab; every other tab of a document (Bút toán, Thanh toán, Nhật ký, a table of
                                      // related records) has the page's padding, the same edge as the head and the tab strip (owner, 2026-12-06:
                                      // the Bút toán table stuck to the drawer's left edge).
                                      documentFrame &&
                                        '[&:not(:has([data-slot=document-frame]))]:p-4 @xl/record:[&:not(:has([data-slot=document-frame]))]:p-6',
                                    )}
                                  >
                                    {!visited.has(tab.value) &&
                                    tab.value !== activeTab &&
                                    tab.value !==
                                      firstTab ? null : tab.value ===
                                      LOG_TAB ? (
                                      <KeptLogTab
                                        type={type}
                                        recordId={recordId}
                                        first={activity}
                                        refreshKey={refreshKey}
                                        open={activeTab === LOG_TAB}
                                      />
                                    ) : tab.value === COMMENTS_TAB ? (
                                      <KeptComments
                                        open={activeTab === COMMENTS_TAB}
                                        type={type}
                                        recordId={recordId}
                                        canComment={data.permissions.comment}
                                        first={feed}
                                        onTotal={setCommentTotal}
                                      />
                                    ) : typeof tab.content === 'function' ? (
                                      <TabBody
                                        render={tab.content}
                                        deps={tab.deps}
                                        page={context}
                                      />
                                    ) : (
                                      tab.content
                                    )}
                                  </TabsContent>
                                ))}
                                {/* One column: the tab's body comes first and the property column (the summary fold) closes the page under it (rule 34 of record-layout.md). */}
                                {!columns &&
                                hasSide &&
                                !documentFrame &&
                                summaryFold ? (
                                  <RecordSummaryFold
                                    footer={
                                      sideColumn === undefined
                                        ? people
                                        : undefined
                                    }
                                  />
                                ) : null}
                                {/* No side column (rule 27): "Người" is the last group of the body, on the record's own tabs only. */}
                                {!documentFrame &&
                                !hasSide &&
                                sideColumn === undefined &&
                                pane &&
                                people ? (
                                  <div
                                    data-slot='record-people-foot'
                                    className='border-t pt-2'
                                  >
                                    {people}
                                  </div>
                                ) : null}
                                {/* Under 64rem the rest of the property column closes the body, then the "Người" group. */}
                                {slotted && !wideFrame && pane ? (
                                  <div
                                    ref={setPropertiesNode}
                                    data-slot='record-properties'
                                    className={cn(slotBox, 'pb-2')}
                                  />
                                ) : null}
                                {slotted && !wideFrame && pane && people ? (
                                  <div className='border-t px-4 @xl/record:px-6'>
                                    {people}
                                  </div>
                                ) : null}
                                {/* A document frame the page does not own the column of has no side column either: "Người" closes its tab. */}
                                {/* (wave 2c) now drawn by the frame itself, at the foot of its right column, through `RecordPeopleContext`. */}
                              </div>
                              {columns ? (
                                <RecordSideColumn footer={people} />
                              ) : null}
                              {/* Rule 27: a record with no group beside "Người" has no empty column; the CSS hides it while its slots are empty. */}
                              {slotted && wideFrame ? (
                                <aside
                                  data-slot='record-property-column'
                                  aria-label={t('doc.scrollSide')}
                                  className='@container/doc sticky top-(--record-sticky-height,0px) h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-var(--record-bar-height,0px))] self-start overflow-y-auto border-l px-4 py-2 [@media(max-height:35rem)]:static [@media(max-height:35rem)]:h-auto [&:not(:has([data-slot=record-summary]:not(:empty),[data-slot=record-properties]:not(:empty)))]:hidden [[data-slot=record-body]:has([data-line-columns])_&]:static! [[data-slot=record-body]:has([data-line-columns])_&]:h-auto! [[data-slot=record-body]:has([data-line-columns])_&]:w-full [[data-slot=record-body]:has([data-line-columns])_&]:max-w-[26rem] [[data-slot=record-body]:has([data-line-columns])_&]:justify-self-end [[data-slot=record-body]:has([data-line-columns])_&]:border-l-0 [[data-slot=record-body]:has([data-line-columns])_&]:pr-6'
                                >
                                  <div
                                    ref={setSummaryNode}
                                    data-slot='record-summary'
                                  />
                                  <div
                                    ref={setPropertiesNode}
                                    data-slot='record-properties'
                                  />
                                  {people}
                                </aside>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        {draftFoot ? (
                          <div
                            data-slot='record-draft-foot'
                            ref={setFootNode}
                            className='@container/doc sticky bottom-0 z-20 mt-auto'
                          >
                            {footBars === 0 && (footSend || saveInHeader) ? (
                              <DraftFootContext.Provider value={null}>
                                <DocBar
                                  shortcuts={false}
                                  sendInline
                                  send={footSend}
                                  onDiscard={undefined}
                                  primary={{
                                    label: t('recordPage.saveDraft'),
                                    shortcut: 'Ctrl S',
                                    disabled: !dirty,
                                    onSelect: () => void save(),
                                  }}
                                />
                              </DraftFootContext.Provider>
                            ) : null}
                          </div>
                        ) : null}
                        {foot ? (
                          <div
                            data-slot='record-foot'
                            className='@container/doc sticky bottom-0 z-10 mt-auto empty:hidden'
                          >
                            {foot(context)}
                          </div>
                        ) : null}
                        {viewPhone ? (
                          <div data-view-foot>
                            <div ref={setViewTotal} data-view-foot-total />
                            <div data-view-foot-buttons ref={setViewButtons}>
                              {creates.length && !waiting ? (
                                <DropdownMenu>
                                  <DropdownMenuTrigger
                                    render={<Button variant='outline' />}
                                  >
                                    <Plus aria-hidden />
                                    {t('recordPage.create')}
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent
                                    align='start'
                                    className='w-auto min-w-44'
                                  >
                                    {creates.map((item) => (
                                      <DropdownMenuItem
                                        key={item.key}
                                        {...(item.to
                                          ? { render: <Link to={item.to} /> }
                                          : { onClick: item.onSelect })}
                                      >
                                        <CreateWords item={item} />
                                      </DropdownMenuItem>
                                    ))}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              ) : null}
                              {footPrint ? (
                                <Button
                                  type='button'
                                  variant={
                                    stateNode || primary || waiting
                                      ? 'outline'
                                      : 'default'
                                  }
                                  data-slot='record-print-button'
                                  onClick={startPrint}
                                >
                                  <Printer aria-hidden />
                                  {headerPrintLabel ?? t('print.button')}
                                </Button>
                              ) : null}
                              {stateNode}
                              {primary}
                            </div>
                          </div>
                        ) : null}
                        {slotted ? (
                          <div
                            ref={attachBarNode}
                            data-slot='record-bar'
                            className='@container/doc sticky bottom-0 z-10 mt-auto empty:hidden'
                          />
                        ) : null}
                      </Tabs>
                    </LineMarksContext.Provider>
                  </div>
                  {leave.dialog}
                  {/* Frappe's "Permanently Cancel <number>?" (form.js:1340): no reason, no notes; one sentence says what happens, and the
                two buttons are told apart. */}
                  <ConfirmDialog
                    open={step?.name === 'cancel'}
                    onClose={() => {
                      if (stepBusy) return;
                      setCancelRefused(undefined);
                      setStep(null);
                    }}
                    title={t('recordPage.cancelTitle', {
                      title: defaultTitle(record),
                    })}
                    // Once refused, "the paper turns into Đã huỷ" is no longer true.
                    description={
                      cancelRefused ? null : t('recordPage.cancelDescription')
                    }
                    cancelLabel={t('recordPage.cancelKeep')}
                    confirmLabel={t('recordPage.cancelConfirm')}
                    busy={stepBusy}
                    disabled={Boolean(cancelRefused)}
                    error={
                      cancelRefused ? (
                        <Alert variant='destructive'>
                          <AlertTitle>
                            <RefusalWords {...cancelRefused} />
                          </AlertTitle>
                        </Alert>
                      ) : null
                    }
                    onConfirm={() => void runStep('cancel', '')}
                  />
                  <ReasonDialog
                    key={step?.name ?? 'none'}
                    step={step?.name === 'cancel' ? null : step}
                    busy={stepBusy}
                    onCancel={() => setStep(null)}
                    onConfirm={(reason) =>
                      step && void runStep(step.name, reason)
                    }
                  />
                  <ConfirmDialog
                    open={confirmDelete}
                    onClose={() => !deleting && setConfirmDelete(false)}
                    title={t('recordPage.deleteTitle', {
                      title: defaultTitle(record),
                    })}
                    description={t('recordPage.deleteDescription')}
                    confirmLabel={t('docs.actions.delete')}
                    busy={deleting}
                    onConfirm={() => void remove()}
                  />
                </DraftFootContext.Provider>
              </RecordPageContext.Provider>
            </ViewSlotsContext.Provider>
          </RecordPeopleContext.Provider>
        </OnRecordPageContext.Provider>
      </RecordSlotsContext.Provider>
    </RecordSummaryContext.Provider>
  );
}
