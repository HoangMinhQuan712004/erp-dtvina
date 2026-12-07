import { ChevronDown, ChevronLeft } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';

import { useDrawerHeadControls } from '#components/drawer-head';
import { ScrollTabs, type ScrollTab } from '#components/scroll-tabs';
import { Button } from '#components/ui/button';
import { Tabs } from '#components/ui/tabs';

import { useListDetail } from './layout.js';

/**
 * The head of a record in the detail pane (mục 4, `DetailHeader`): a 32px identity tile, the name (16px, bold), a
 * state label if any, the description, the record's ⋯ menu, and the tabs under it. The name and the description wrap,
 * never cut with "…" (components.md, "Responsive check"), so a phone shows a long description on two lines. It never scrolls. When the list is not beside it (one pane, or a detail that hides the list) the
 * name becomes a switcher that opens the list. Codes and technical details belong in "Sửa thông tin", not here.
 * In a bare drawer (a user's profile) the drawer's expand button leads this row and its × ends it, so no empty bar
 * sits above the name (owner, 2026-11-24).
 */
export function DetailHeader({
  kind,
  facts,
  tile,
  title,
  badge,
  description,
  actions,
  pager,
  menu,
  switchLabel,
  back,
  tabs,
}: {
  /** The record's kind, a small muted label above the name (record-layout.md rule 1): "Người dùng", "Vai trò". */
  readonly kind?: string;
  /** The facts line (record-layout.md rule 3): muted label, dark value, wrapping whole pairs and never a grid. */
  readonly facts?: readonly {
    readonly label: string;
    readonly value: ReactNode;
  }[];
  readonly tile: ReactNode;
  readonly title: string;
  readonly badge?: ReactNode;
  readonly description?: ReactNode;
  /** Buttons of the record before the pager and the menu, such as "Sơ đồ" or "Khôi phục". */
  readonly actions?: ReactNode;
  /** The ‹ › buttons that step to the previous and next record of the list, before the menu. */
  readonly pager?: ReactNode;
  /** The ⋯ menu (`RowActions`). */
  readonly menu?: ReactNode;
  /** The switcher's accessible name, such as "Chọn vai trò khác". */
  readonly switchLabel: string;
  /** A ‹ back button before the tile (the wide-list variant, or a view reached from the list's foot). */
  readonly back?: { readonly label: string; readonly onClick: () => void };
  /** `DetailTabs`. */
  readonly tabs?: ReactNode;
}): ReactElement {
  const { listInline, openList } = useListDetail();
  const drawer = useDrawerHeadControls();
  const end = actions || pager || menu || drawer;
  // Rule 38: the pane scrolls as one page. The head row (back, tile, name, actions) and the tabs stay; the description and the
  // facts between them scroll away with the body. The tabs stick under the row, whose height the row reports in
  // `--detail-head-height`.
  const rowRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    const host = row?.parentElement;
    if (!row || !host) return;
    const write = () =>
      host.style.setProperty('--detail-head-height', `${row.offsetHeight}px`);
    write();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(write);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);
  return (
    <header data-slot='detail-header' className='contents'>
      <div
        ref={rowRef}
        data-slot='detail-head-row'
        className='sticky top-0 z-20 flex min-w-0 shrink-0 items-start gap-2 bg-background px-3 pt-3 pb-2 md:gap-3 md:px-5 md:pt-4'
      >
        {drawer?.start}
        {back ? (
          <Button
            variant='ghost'
            size='icon-sm'
            className='-ml-1 shrink-0 pointer-coarse:size-11'
            aria-label={back.label}
            title={back.label}
            onClick={back.onClick}
          >
            <ChevronLeft />
          </Button>
        ) : null}
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          {kind ? (
            <p
              data-slot='detail-kind'
              className='text-12 font-medium text-muted-foreground'
            >
              {kind}
            </p>
          ) : null}
          <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
            {listInline ? (
              <>
                {tile}
                <h2 className='min-w-0 text-16 font-semibold break-words'>
                  {title}
                </h2>
              </>
            ) : (
              <Button
                variant='outline'
                className='h-auto max-w-full min-w-0 justify-start gap-2 py-1 pr-2 pl-1.5 text-left whitespace-normal'
                aria-label={`${switchLabel}: ${title}`}
                aria-haspopup='dialog'
                onClick={openList}
              >
                {tile}
                <h2 className='min-w-0 text-16 font-semibold break-words'>
                  {title}
                </h2>
                <ChevronDown className='shrink-0 text-muted-foreground' />
              </Button>
            )}
            {badge}
          </div>
        </div>
        {end ? (
          <div className='flex shrink-0 items-center gap-1'>
            {actions}
            {pager ? (
              <div data-slot='detail-pager' className='flex items-center'>
                {pager}
              </div>
            ) : null}
            {menu}
            {drawer?.end}
          </div>
        ) : null}
      </div>
      {description || (facts && facts.length > 0) ? (
        <div
          data-slot='detail-meta'
          className='flex min-w-0 flex-col gap-1 bg-background px-3 pb-1 md:px-5'
        >
          {description ? (
            // A div, not a p: a description may hold block content (a unit's path is a <nav>), which a p cannot contain.
            <div
              data-slot='detail-description'
              className='min-w-0 text-sm break-words text-muted-foreground'
            >
              {description}
            </div>
          ) : null}
          {facts && facts.length > 0 ? (
            <dl
              data-slot='detail-facts'
              className='flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 text-13'
            >
              {facts.map((fact) => (
                <div key={fact.label} className='flex min-w-0 gap-1.5'>
                  <dt className='text-muted-foreground'>{fact.label}</dt>
                  <dd className='min-w-0 wrap-anywhere'>{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      ) : null}
      {tabs ? (
        <div
          data-slot='detail-tabs'
          className='sticky top-(--detail-head-height,0px) z-20 border-b bg-background px-3 md:px-5'
        >
          {tabs}
        </div>
      ) : (
        <div className='h-3 border-b' />
      )}
    </header>
  );
}

/**
 * The record's tabs (mục 4, `DetailTabs`): at most five, a count only on a tab that is a list ("Người nhận 13"),
 * scrolling sideways on a phone. The caller keeps the tab in the address.
 */
export function DetailTabs({
  value,
  tabs,
  label,
  onChange,
}: {
  readonly value: string;
  readonly tabs: readonly ScrollTab[];
  readonly label: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(String(next))}>
      <div className='[&>div]:border-b-0'>
        <ScrollTabs tabs={tabs} value={value} label={label} />
      </div>
    </Tabs>
  );
}
