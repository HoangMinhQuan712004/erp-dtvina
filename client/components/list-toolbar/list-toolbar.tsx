import type { ReactElement, ReactNode } from 'react';

import { AppliedActions, ResetButton } from './applied-row.js';
import type {
  DataTableQuickTabs,
  DataTableSavedViews,
  DataTableToggle,
} from './model.js';
import { QuickTabs, ToggleChip, ToggleChips } from './quick-tabs.js';
import { ScrollRow } from './scroll-row.js';
import type { SavedViewsStore } from './saved-views.js';

/**
 * The first row of a list that has quick tabs or toggle chips (docs/design/accounting-ui.md, "Mô hình lọc chung"): the
 * tabs on the left, the toggle chips at the end of the row. A list with toggles and no tabs gets the chips alone.
 */
export function ListToolbarTop({
  quickTabs,
  toggles,
}: {
  readonly quickTabs?: DataTableQuickTabs;
  readonly toggles?: readonly DataTableToggle[];
}): ReactElement | null {
  const chips = toggles?.length ? <ToggleChips toggles={toggles} /> : null;
  if (quickTabs) return <QuickTabs tabs={quickTabs} trailing={chips} />;
  if (!chips) return null;
  return (
    <div data-slot='toggle-row' className='flex items-center justify-end'>
      {chips}
    </div>
  );
}

/**
 * The row of what applies: the condition chips (those no other control holds), then "Về mặc định" and "Lưu bộ lọc".
 * It is not there at all while nothing is applied, so no 28px of empty space stands under the toolbar.
 */
export function ListToolbarReset({
  modified,
  onReset,
}: {
  readonly modified: boolean;
  readonly onReset: () => void;
}): ReactElement | null {
  return modified ? <ResetButton onReset={onReset} /> : null;
}

export function ListToolbarApplied({
  chips,
  hasChips,
  toggleChips = [],
  modified,
  savedViews,
  store,
}: {
  readonly chips: ReactNode;
  readonly hasChips: boolean;
  /** Toggle chips that are on while the toolbar is folded (under 640px): they show first in the row, a press turns one off. */
  readonly toggleChips?: readonly DataTableToggle[];
  /** The tab, a toggle or a condition departs from the default. */
  readonly modified: boolean;
  readonly savedViews?: DataTableSavedViews;
  readonly store?: SavedViewsStore;
}): ReactElement | null {
  // Without a condition chip there is no row: "Về mặc định" then stands at the end of the toolbar row
  // (`ListToolbarReset`), so a changed tab or the "Đã huỷ" chip never adds a line.
  if (!hasChips) return null;
  // Under 640px the row is one line that scrolls sideways, with a fade at the edge that has more behind it.
  return (
    <ScrollRow
      data-slot='applied-row'
      className='items-center gap-1.5 sm:flex-wrap sm:overflow-visible pointer-coarse:gap-y-3 max-sm:flex-nowrap max-sm:*:shrink-0 max-sm:[&_[data-slot=data-table-filter-chip-item]]:shrink-0 max-sm:[&_[data-slot=data-table-filter-chip-item]]:max-w-none max-sm:[&_[data-slot=data-table-filter-chip]]:max-w-none max-sm:[&_[data-slot=data-table-filter-chip]_*]:whitespace-nowrap'
    >
      {toggleChips.map((toggle) => (
        <ToggleChip key={toggle.key} toggle={toggle} />
      ))}
      {chips}
      <AppliedActions
        modified={modified}
        onReset={() => savedViews?.reset()}
        store={store}
        query={savedViews?.query ?? ''}
      />
    </ScrollRow>
  );
}
