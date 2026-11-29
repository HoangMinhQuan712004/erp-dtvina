import { useTranslation } from '@nocobase/i18n/client';
import type { Column, Table as TableInstance } from '@tanstack/react-table';
import { BookmarkIcon, EllipsisIcon, ListChecksIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

import { SortMenuItems } from './sort-menu.js';

/**
 * The "⋯" of the list toolbar under 640px (docs/design/accounting-ui.md, "Làm lại 3"): the host's extras (the export)
 * and the sort in one menu, so the toolbar is one row of search, "Lọc" and "⋯" and a dropped button never takes a line.
 * A dot marks an applied sort. An icon button, so a light one with a name.
 */
export function ToolbarMoreMenu<TData>({
  table,
  items,
  getColumnLabel,
  onReset,
  onSaved,
  onSelectMode,
}: {
  readonly table: TableInstance<TData>;
  /** The host's menu items, before the sort. */
  readonly items?: ReactNode;
  /** Without it the menu has no sort. */
  readonly getColumnLabel?: (column: Column<TData, unknown>) => ReactNode;
  /** "Về mặc định", for a tab or a chip turned away from it while no row of condition chips holds the button. */
  readonly onReset?: () => void;
  /** Opens "Bộ lọc đã lưu", which has no button of its own on a narrow toolbar. */
  readonly onSaved?: () => void;
  /** "Chọn nhiều": turns on selecting on a list whose cards carry no checkbox until asked. */
  readonly onSelectMode?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const canSort =
    getColumnLabel !== undefined &&
    table.getAllColumns().some((column) => column.getCanSort());
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='secondary'
            size='icon'
            data-slot='toolbar-more'
            aria-label={t('listToolbar.more')}
            className='relative shrink-0 pointer-coarse:size-11'
          />
        }
      >
        <EllipsisIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-auto min-w-48'>
        {onReset || onSaved ? (
          <DropdownMenuGroup>
            {onReset ? (
              <DropdownMenuItem
                data-slot='reset-filters'
                className='pointer-coarse:min-h-11'
                onClick={onReset}
              >
                {t('listToolbar.applied.reset')}
              </DropdownMenuItem>
            ) : null}
            {onSaved ? (
              <DropdownMenuItem
                className='pointer-coarse:min-h-11'
                onClick={onSaved}
              >
                <BookmarkIcon aria-hidden />
                {t('listToolbar.saved.button')}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        ) : null}
        {(onReset || onSaved) && (items || onSelectMode || canSort) ? (
          <DropdownMenuSeparator />
        ) : null}
        {items}
        {onSelectMode ? (
          <DropdownMenuItem
            data-slot='select-mode'
            className='pointer-coarse:min-h-11'
            onClick={onSelectMode}
          >
            <ListChecksIcon aria-hidden />
            {t('listToolbar.selectMany')}
          </DropdownMenuItem>
        ) : null}
        {(items || onSelectMode) && canSort ? <DropdownMenuSeparator /> : null}
        {canSort ? (
          <SortMenuItems table={table} getColumnLabel={getColumnLabel} />
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
