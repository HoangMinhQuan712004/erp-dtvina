import type { LucideIcon } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';

import type {
  CatalogRefs,
  DocumentCardParts,
  DocumentExtraColumn,
  DocumentCellRenderers,
  DocumentTypeDescription,
} from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import type { RecordTab } from '#components/record-page/record-page';

import type { CatalogDraft, FormProblems } from '../../catalogs/form-model.js';

/** The bottom bar a form screen draws (save, discard). */
export interface ScreenBar {
  readonly send?: { readonly label: string; readonly onSelect: () => void };
  readonly onSave: () => void;
  readonly busy?: boolean;
  readonly edited: number;
  readonly onDiscard?: () => void;
  /** The page already binds Ctrl S (a record page does). */
  readonly pageSaves?: boolean;
}

/** What a screen's fields component receives from the create and the record screens. */
export interface ScreenFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the fields read only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  /** The names of the people the record names (`ref: user` cells), by id; the add screen has none. */
  readonly people?: Readonly<Record<string, string>>;
  /** The titles of the organisation units the record names, by id. */
  readonly units?: Readonly<Record<string, string>>;
  readonly idPrefix: string;
  readonly bar?: ScreenBar;
  /** The saved record's id (a record screen); left out in the add screen. */
  readonly recordId?: string;
  /** The saved record as the server holds it, for what the draft does not carry (status, progress). */
  readonly record?: Readonly<Record<string, unknown>>;
  /** Asks the record screen to read the record again (after a run, a retry). */
  readonly onReload?: () => void;
  /** Whether the viewer may change the record (the run and retry buttons need `update`). */
  readonly canChange?: boolean;
  readonly after?: ReactNode;
}

/** One form-type screen of B12: where it lives, how it is worded and which fields it draws. */
/** The view of a record that is no longer a draft, in a project of short forms (de-bai-man-xem.md). */
export interface ScreenView {
  /** Only for a company without Kế toán (a card with its books keeps the full screen). */
  readonly booksOffOnly?: boolean;
  readonly left: (
    page: RecordPageContextValue,
    description: DocumentTypeDescription,
  ) => ReactNode;
  /** The first tab, in place of the fields; `hides` names the extra tabs it stands for. */
  readonly tab: {
    readonly labelKey: string;
    readonly main: (
      page: RecordPageContextValue,
      description: DocumentTypeDescription,
    ) => ReactNode;
    readonly hides?: readonly string[];
  };
  /** The head: its name, and the quiet words after it (a key, or the record's number). */
  readonly title?: (record: Readonly<Record<string, unknown>>) => string;
  readonly typeLabel: (record: Readonly<Record<string, unknown>>) => string;
}

export interface ScreenConfig {
  readonly view?: ScreenView;
  readonly key: string;
  readonly icon: LucideIcon;
  readonly path: string;
  readonly routeName: string;
  /** The module the screen's list is mounted under, when it is not Kế toán (`/purchasing`). */
  readonly base?: string;
  /** The translation key of the type's title (the list's heading, the breadcrumb). */
  readonly titleKey: string;
  /** The word a project of short forms uses for the type instead ("Thiết bị" for a fixed asset). */
  readonly shortTitleKey?: string;
  /** The short list of a subsystem that draws its tile and its own words on the "new" button (Thiết bị). */
  readonly shortNewKey?: string;
  /** A paper nobody approves: its list says "Đã xác nhận" and draws its tile. */
  readonly confirmsOnly?: boolean;
  /** The words of the type's card on a phone, where its fields would say too little. */
  readonly cardParts?: DocumentCardParts;
  /** What the short list adds to the type's fields, and which of those start hidden. */
  readonly listExtras?: {
    readonly columns: readonly (Omit<DocumentExtraColumn, 'title'> & {
      /** The translation key of the heading. */
      readonly titleKey: string;
    })[];
    readonly hidden: readonly string[];
  };
  readonly text: {
    readonly new: string;
    readonly newTitle: string;
    readonly created: string;
    readonly createFailed: string;
    readonly infoTab: string;
    /** The tab's label while Kế toán is off (the repair's invoices tab is not a tab of invoices then). */
    readonly infoTabBooksOff?: string;
  };
  /** A document is approved before it works; a catalog type is not. */
  readonly approvable: boolean;
  /** The list has no "Thêm" button: the records are made from another screen (an invoice's Tạo menu). */
  readonly noCreateButton?: boolean;
  /** A module's part of the type: every tab of the list holds these conditions. */
  readonly listOnly?: readonly {
    readonly field: string;
    readonly op: 'eq';
    readonly value: string;
  }[];
  /** Columns and filters of the screen's list left out, such as the one `listOnly` fixes. */
  readonly listWithout?: readonly string[];
  readonly Fields: ComponentType<ScreenFieldsProps>;
  /** In the short edition the fields are a short form that fills the drawer and offers "Xác nhận". */
  readonly shortFrame?: boolean;
  /** Cells of the list drawn by the screen (a card's state in its own colour), by field name. */
  readonly listCells?: DocumentCellRenderers;
  /** The values a new record starts with, beside the type's own defaults. */
  readonly initial?: () => Record<string, string>;
  /** Values of a new record that only the short form starts with: what it has no box for. */
  readonly shortInitial?: Readonly<Record<string, string>>;
  /** The body of the create request when the generic one (every field of the form) is not right. */
  readonly body?: (
    description: DocumentTypeDescription,
    draft: CatalogDraft,
  ) => Record<string, unknown>;
  /** The body of the save of a record, from what changed; left out, the generic diff. */
  readonly changes?: (
    description: DocumentTypeDescription,
    base: CatalogDraft,
    draft: CatalogDraft,
  ) => Record<string, unknown> | undefined;
  /**
   * The add form can start from another record (`?<param>=<id>`: a dunning from an overdue invoice): `load` asks the server for
   * the values and the rows, which fill the form as a saved record's would. A refusal is said in the person's words and the
   * form opens blank.
   */
  readonly from?: {
    readonly param: string;
    /** The add form has no meaning without it (a payment request is made from an invoice): says so instead of a blank form. */
    readonly required?: { readonly titleKey: string; readonly textKey: string };
    readonly load: (
      api: {
        request: <T>(options: { path: string }) => Promise<T>;
      },
      id: string,
      params: URLSearchParams,
    ) => Promise<{
      readonly values: Readonly<Record<string, unknown>>;
      readonly lines: Readonly<
        Record<string, readonly Record<string, unknown>[]>
      >;
    }>;
  };
  /**
   * The type posts to the ledger of its own (asset, repair, capitalisation: `accounting:` on the server): its record has a
   * "Bút toán N" tab. A type that only makes another document (a revaluation's journal entries) lists that one under "Liên quan".
   */
  readonly ledger?: boolean;
  /** The type's own state as a second chip in the header beside the document's (rule 1); null when it adds nothing. */
  readonly stateBadge?: (
    record: Readonly<Record<string, unknown>>,
  ) => ReactNode;
  /** The number of the first tab ("Khoản quá hạn 3"): how many rows the type's main table holds; left out, no number. */
  readonly mainCount?: (draft: CatalogDraft) => number;
  /** Whether the saved record may still be edited by the person (a draft document; a merge that did not succeed). */
  readonly editable?: (record: Readonly<Record<string, unknown>>) => boolean;
  /** Tabs beside the information tab, drawn from the same draft and the same save (the periods of a budget). */
  readonly extraTabs?: (context: ScreenTabContext) => readonly RecordTab[];
  /** Buttons in the record's header beside the state (a budget's "Sửa đổi"). */
  readonly stateActions?: (page: RecordPageContextValue) => ReactNode;
  /** What the draft breaks before it is sent, by cell (the periods that do not add up): the save stops and names the cell. */
  readonly validate?: (
    description: DocumentTypeDescription,
    draft: CatalogDraft,
  ) => FormProblems;
}

/** What an extra tab of a record screen is told: the draft being edited, and the way to change it. */
export interface ScreenTabContext {
  /** Words for the tab's label (the tab list is built outside the render of its content). */
  readonly t: (key: string) => string;
  readonly description: DocumentTypeDescription | undefined;
  /** Kế toán is off: the tabs that show money, depreciation or entries are left out. */
  readonly booksOff: boolean;
  /** A project of short forms with assets: the card shows the work on its machine. */
  readonly machines?: boolean;
  /** How many rows the card's own tabs hold, said beside their names. */
  readonly workCount?: number;
  readonly movementCount?: number;
  /** The draft of the page now: the saved record, or what the person has changed of it. */
  readonly draftOf: (page: RecordPageContextValue) => CatalogDraft | undefined;
  /** Whether the person may change the draft (a draft document they may update). */
  readonly mayEdit: (page: RecordPageContextValue) => boolean;
  readonly edit: (page: RecordPageContextValue, draft: CatalogDraft) => void;
}
