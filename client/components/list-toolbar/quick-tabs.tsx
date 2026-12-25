import { EyeIcon, EyeOffIcon } from 'lucide-react';
import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import type { DataTableQuickTabs, DataTableToggle } from './model.js';
import { ScrollRow } from './scroll-row.js';

/**
 * The quick tabs of a list (docs/design/accounting-ui.md, "Mô hình lọc chung"): words with a 2px line under the chosen
 * one, no border and no ground, so they are not mistaken for buttons or chips. One value of one field; a tab carries a
 * number only when its list says so (a tab of work waiting, as the mocks of Mua hàng draw it). A row of tabs scrolls sideways on a phone, each 44px under a finger.
 *
 * To turn the tabs off, delete the `quickTabs` declaration of the list (see components.md, "client/components/list-toolbar/").
 */
export function QuickTabs({
  tabs,
  trailing,
}: {
  readonly tabs: DataTableQuickTabs;
  /** The toggle chips: they end the row of the tabs. */
  readonly trailing?: ReactElement | null;
}): ReactElement {
  const listRef = useRef<HTMLDivElement>(null);
  // The chosen tab is in sight also when the address chose it (a phone showed the other tabs, not the chosen one). Only
  // the row moves, never the page. The counts widen the tabs when they arrive, so they are watched too.
  const counts = tabs.tabs.map((tab) => tab.count ?? '').join(',');
  useEffect(() => {
    const row = listRef.current;
    const chosen = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row || !chosen) return;
    const box = row.getBoundingClientRect();
    const own = chosen.getBoundingClientRect();
    if (own.left < box.left) row.scrollLeft -= box.left - own.left + 32;
    else if (own.right > box.right)
      row.scrollLeft += own.right - box.right + 32;
  }, [tabs.value, counts]);
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const count = tabs.tabs.length;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? count - 1
          : (index + step + count) % count;
    const buttons =
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[next]?.focus();
    tabs.onChange(tabs.tabs[next].value);
  };
  return (
    <div
      data-slot='quick-tabs-row'
      // Under 640px the toggle chips drop under the tabs, so they never cover a tab that scrolls past them.
      className='flex items-end justify-between gap-3 sm:border-b sm:border-border max-sm:flex-col max-sm:items-stretch max-sm:gap-1'
    >
      <ScrollRow
        ref={listRef}
        role='tablist'
        aria-label={tabs.label}
        data-slot='quick-tabs'
        className='gap-0.5 sm:-mb-px pointer-coarse:gap-1 max-sm:border-b max-sm:border-border'
      >
        {tabs.tabs.map((tab, index) => {
          const selected = tab.value === tabs.value;
          return (
            <button
              key={tab.value}
              type='button'
              role='tab'
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              title={tab.title}
              data-slot='quick-tab'
              data-value={tab.value}
              className={cn(
                'relative shrink-0 cursor-pointer border-b-2 px-3 py-1.5 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:px-4 pointer-coarse:py-2.5',
                selected
                  ? 'border-primary font-medium text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
              onClick={() => tabs.onChange(tab.value)}
              onKeyDown={(event) => move(event, index)}
            >
              {tab.label}
              {tab.count ? (
                <span
                  data-slot='quick-tab-count'
                  className={cn(
                    'ml-1 font-semibold tabular-nums',
                    tab.countTone === 'danger' && 'text-destructive',
                    tab.countTone === 'warning' && 'text-tone-amber-foreground',
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </ScrollRow>
      {trailing}
    </div>
  );
}

/**
 * A toggle chip ("Đã huỷ", "Đầu kỳ"): a light ground, no border, an eye that is struck through while the chip is off.
 * On, the ground is `--accent` and the eye opens. Not a button: it has no verb, only a state (`aria-pressed`).
 */
export function ToggleChip({
  toggle,
  className,
}: {
  readonly toggle: DataTableToggle;
  readonly className?: string;
}): ReactElement {
  const Icon = toggle.on ? EyeIcon : EyeOffIcon;
  return (
    <button
      type='button'
      aria-pressed={toggle.on}
      title={toggle.title}
      data-slot='toggle-chip'
      data-toggle={toggle.key}
      data-state={toggle.on ? 'on' : 'off'}
      className={cn(
        'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:px-3',
        toggle.on
          ? 'bg-accent font-medium text-accent-foreground'
          : 'bg-muted text-muted-foreground hover:text-foreground',
        className,
      )}
      onClick={() => toggle.onChange(!toggle.on)}
    >
      <Icon aria-hidden className='size-3.5' />
      {toggle.label}
    </button>
  );
}

/** The toggle chips as one group, for the end of the tab row (or alone when a list has toggles but no tabs). */
export function ToggleChips({
  toggles,
  inline = false,
}: {
  readonly toggles: readonly DataTableToggle[];
  /** On the toolbar's own row (a list with no tabs), not at the end of the tab row. */
  readonly inline?: boolean;
}): ReactElement | null {
  if (!toggles.length) return null;
  return (
    <div
      data-slot='toggle-chips'
      className={
        inline
          ? 'flex shrink-0 items-center gap-1.5'
          : 'flex shrink-0 items-center gap-1.5 sm:mb-1 max-sm:self-end'
      }
    >
      {toggles.map((toggle) => (
        <ToggleChip key={toggle.key} toggle={toggle} />
      ))}
    </div>
  );
}
