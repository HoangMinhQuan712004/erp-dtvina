import { useTranslation } from '@nocobase/i18n/client';
import { ListFilter } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#components/ui/sheet';
import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';

/**
 * The filter bar every accounting report stands on (docs/design/table.md item 5, "Hàng lọc"; components.md, "Khung báo
 * cáo: hàng lọc chính, bộ lọc phụ, chip"). One line: the two or three filters a person changes most, all one height and
 * one kind of box; then "Lọc" with the number of secondary filters on; then one chip for each secondary filter that is
 * on ("Nhóm: Đại lý cấp 1 ×"), a press on a chip opens the panel again and its × lets go of that filter. The secondary
 * filters and the switches live in the panel, one to a row under a plain name, the controls boxed like any form's: a
 * popover on a tablet and a desktop, a bottom sheet on a phone. The panel mounts only while open, so the controls are
 * never twice in the page for a screen reader.
 */

interface PanelControl {
  /** Opens the panel: a chip's body asks for it. */
  readonly open: () => void;
}
const PanelContext = createContext<PanelControl | null>(null);

/** A secondary filter of a report: its row in the panel and what it shows on the line while it is on. */
export interface ReportFilter {
  readonly key: string;
  /** The name over its control in the panel, "Khoảng tuổi (ngày)". */
  readonly label: string;
  /** A line of help under the name, when the control alone is not clear. */
  readonly hint?: string;
  /** The control in the panel, the panel's width (a switch is the whole row, with its own short label). */
  readonly control: ReactNode;
  /** A switch sits in the panel's second block, apart from the boxes. */
  readonly kind?: 'field' | 'switch';
  /** Whether it is on (not its first value): it counts on "Lọc" and its chips show. */
  readonly on: boolean;
  /** The chips of this filter on the line while it is on (`FilterChip`, `PickChip` or `ChipList`). */
  readonly chips?: ReactNode;
}

/** A chip on the line: the filter's name and value, a press opens the panel, the × lets go. */
export function FilterChip({
  label,
  text,
  onRemove,
}: {
  readonly label: string;
  readonly text: string;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const panel = useContext(PanelContext);
  const full = label ? `${label}: ${text}` : text;
  return (
    <span
      data-slot='report-chip'
      data-filter-chip
      className='inline-flex h-8 max-w-80 shrink-0 items-center rounded-md bg-accent pr-1 text-[13px] pointer-coarse:h-11'
    >
      <button
        type='button'
        title={full}
        aria-label={full}
        className='min-w-0 truncate rounded-sm pr-1 pl-2 text-left focus-visible:outline-2 focus-visible:outline-ring'
        onClick={() => panel?.open()}
      >
        {label ? (
          <span className='text-muted-foreground'>{label}: </span>
        ) : null}
        {text}
      </button>
      <button
        type='button'
        aria-label={t('accountingReports.filters.remove', { name: full })}
        className='relative inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-[""]'
        onClick={onRemove}
      >
        <XMark />
      </button>
    </span>
  );
}

function XMark(): ReactElement {
  return (
    <svg
      viewBox='0 0 24 24'
      className='size-3.5'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
      aria-hidden
    >
      <path d='M18 6 6 18M6 6l12 12' />
    </svg>
  );
}

export function ReportFilterBar({
  main,
  filters,
  filtered,
  onClearSecondary,
  onClear,
}: {
  /** The filters on the line: two or three, the ones the report is read by. */
  readonly main: ReactNode;
  readonly filters: readonly ReportFilter[];
  /** Whether anything at all is filtered, the line's own filters included: then "Xoá bộ lọc" ends the line. */
  readonly filtered: boolean;
  /** Puts the secondary filters back to their first values (the panel's "Xoá bộ lọc"). */
  readonly onClearSecondary: () => void;
  /** Puts every filter back (the line's "Xoá bộ lọc"). */
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  const count = filters.filter((filter) => filter.on).length;
  const openPanel = useCallback(() => setOpen(true), []);
  const control = useMemo<PanelControl>(() => ({ open: openPanel }), [openPanel]);
  const fields = filters.filter((filter) => filter.kind !== 'switch');
  const switches = filters.filter((filter) => filter.kind === 'switch');

  const panel = (
    <div data-slot='report-filter-panel' className='flex flex-col gap-3.5'>
      {fields.map((filter) => (
        <div key={filter.key} className='flex flex-col gap-1.5'>
          <span className='text-sm font-medium'>{filter.label}</span>
          {filter.hint ? (
            <span className='-mt-1 text-xs text-muted-foreground'>
              {filter.hint}
            </span>
          ) : null}
          {filter.control}
        </div>
      ))}
      {switches.length ? (
        <div
          className={cn(
            'flex flex-col gap-3',
            fields.length > 0 && 'border-t pt-4',
          )}
        >
          {switches.map((filter) => (
            <div key={filter.key} className='flex flex-col gap-0.5'>
              {filter.control}
              {filter.hint ? (
                <span className='pl-12 text-xs text-muted-foreground'>
                  {filter.hint}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className='sticky bottom-0 -mx-1 flex justify-end gap-2 bg-popover px-1 pt-1 max-md:bg-background'>
        {count ? (
          <Button variant='ghost' onClick={onClearSecondary}>
            {t('filterBar.clear')}
          </Button>
        ) : null}
        <Button onClick={() => setOpen(false)}>{t('filterBar.done')}</Button>
      </div>
    </div>
  );
  const label = count
    ? t('filterBar.filterOn', { count })
    : t('filterBar.filter');
  const button = (
    <Button
      variant='outline'
      aria-label={label}
      data-slot='report-filter-button'
      className={cn(count && 'border-primary/40 text-primary')}
    />
  );
  const buttonContent = (
    <>
      <ListFilter aria-hidden />
      {t('filterBar.filter')}
      {count ? (
        <span className='rounded-sm bg-primary px-1.5 text-xs leading-5 text-primary-foreground tabular-nums'>
          {count}
        </span>
      ) : null}
    </>
  );
  return (
    <PanelContext.Provider value={control}>
      <div
        data-slot='report-filter-bar'
        className='flex w-full flex-wrap items-center gap-2'
      >
        {main}
        {filters.length ? (
          phone ? (
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger render={button}>{buttonContent}</SheetTrigger>
              <SheetContent
                side='bottom'
                className='max-h-[85dvh] gap-0 overflow-y-auto rounded-t-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
              >
                <SheetHeader className='p-0 pb-4'>
                  <SheetTitle>{t('filterBar.filters')}</SheetTitle>
                </SheetHeader>
                {open ? panel : null}
              </SheetContent>
            </Sheet>
          ) : (
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger render={button}>{buttonContent}</PopoverTrigger>
              <PopoverContent
                align='start'
                aria-label={t('filterBar.filters')}
                className='max-h-[calc(100dvh-7rem)] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto'
              >
                {open ? panel : null}
              </PopoverContent>
            </Popover>
          )
        ) : null}
        {filters.map((filter) =>
          filter.on && filter.chips ? (
            <span key={filter.key} className='contents'>
              {filter.chips}
            </span>
          ) : null,
        )}
        {filtered ? (
          <Button variant='ghost' onClick={onClear}>
            {t('filterBar.clear')}
          </Button>
        ) : null}
      </div>
    </PanelContext.Provider>
  );
}
