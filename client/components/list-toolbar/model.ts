import type { FilterCondition } from '#components/data-table/filter-model';

/*
 * What a list tells `DataTable` about its quick tabs, toggle chips and saved filters (docs/design/accounting-ui.md,
 * "Làm lại 3", "Mô hình lọc chung"). `DataTable` draws them and knows nothing of the URL: `useToolbarUrlState` is the
 * host's side, which keeps them on the address and answers with the pieces below. Every one is optional and off by
 * default, so a list that passes none looks as it did.
 */

/** One quick tab: one value of the one field people read the list by. It is not a condition chip. */
export interface QuickTab {
  readonly value: string;
  readonly label: string;
  readonly title?: string;
  /** Records behind the tab that call for work, written after its label; nothing at zero. */
  readonly count?: number;
  readonly countTone?: 'danger' | 'warning';
  /** What the tab asks of the server; the list reads it, the toolbar only shows the tab. */
  readonly conditions?: readonly FilterCondition[];
}

/** A list's quick tabs, the first being the default. Leave `quickTabs` out of a list to turn them off. */
export interface QuickTabsDeclaration {
  /** The tab list's accessible name. */
  readonly label: string;
  readonly tabs: readonly QuickTab[];
  /** The URL key of the chosen tab. */
  readonly param?: string;
}

/** What `DataTable` draws: the declaration with the chosen tab. */
export interface DataTableQuickTabs {
  readonly label: string;
  readonly tabs: readonly Pick<
    QuickTab,
    'value' | 'label' | 'title' | 'count' | 'countTone'
  >[];
  readonly value: string;
  readonly onChange: (value: string) => void;
}

/** A toggle chip: one yes or no that narrows or widens the list, such as "Đã huỷ" (hidden until turned on). */
export interface ToggleDeclaration {
  readonly key: string;
  /** The URL key; the chip is on with `1` there. */
  readonly param: string;
  readonly label: string;
  /** What the chip means, for `title`. */
  readonly title: string;
  /** On when the page opens; off for something a list hides by default. */
  readonly defaultOn?: boolean;
}

export interface DataTableToggle {
  readonly key: string;
  readonly label: string;
  readonly title: string;
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
}

/** The saved filters of a list: the current one as a query string, and how to apply or leave one. */
export interface DataTableSavedViews {
  /** The tab, toggles and conditions now applied, as a query string (`tab=unpaid&filter=…`); empty at the default. */
  readonly query: string;
  /** Applies a saved query: the tab, toggles and conditions become what it holds. */
  readonly apply: (query: string) => void;
  /** Back to what the page opened with: tab, toggles and conditions (the search, sort and columns stay). */
  readonly reset: () => void;
}

/** A saved filter, kept with the person's column settings of the table. */
export interface SavedView {
  readonly id: string;
  readonly name: string;
  readonly query: string;
}

export const MAX_SAVED_VIEWS = 20;
export const MAX_VIEW_NAME = 60;

/** One-click conditions of the "Lọc" popover, such as "Quá hạn trên 30 ngày". */
export interface ConditionSuggestion {
  readonly key: string;
  readonly label: string;
  readonly conditions: readonly FilterCondition[];
}
