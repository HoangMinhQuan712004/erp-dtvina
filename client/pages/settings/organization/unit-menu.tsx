import { EllipsisVerticalIcon } from 'lucide-react';
import type { ReactElement, RefObject } from 'react';
import { cn } from 'cn';

import type { RowAction } from '#components/row-actions';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

/**
 * A unit's "⋮" menu where `RowActions` does not fit: on a tree row, an org-chart card and the unit's own header. The
 * same items in the same order (`useUnitActions().menuFor`), destructive ones last after a line. It can be opened from
 * the keyboard by the owner (the tree opens it on Shift+F10), and then hands focus back to `returnFocus`.
 */
export function UnitMenu({
  label,
  actions,
  open,
  onOpenChange,
  returnFocus,
  focusable = true,
  className,
}: {
  readonly label: string;
  readonly actions: readonly RowAction[];
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  /** Where focus goes when the menu closes; the trigger by default. */
  readonly returnFocus?:
    RefObject<HTMLElement | null> | (() => HTMLElement | boolean);
  /**
   * False keeps the trigger out of the Tab order: inside an ARIA tree item, whose keyboard opens the menu itself (APG
   * tree pattern: an item holds no interactive element of its own).
   */
  readonly focusable?: boolean;
  readonly className?: string;
}): ReactElement | null {
  if (!actions.length) return null;
  const regular = actions.filter((action) => !action.destructive);
  const destructive = actions.filter((action) => action.destructive);
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={label}
            title={label}
            tabIndex={focusable ? undefined : -1}
            className={cn('shrink-0', className)}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          />
        }
      >
        <EllipsisVerticalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className='w-auto min-w-44'
        finalFocus={returnFocus}
      >
        {regular.length ? (
          <DropdownMenuGroup>
            {regular.map((action) => (
              <DropdownMenuItem
                key={action.key}
                disabled={action.disabled}
                onClick={action.onClick}
                render={action.render}
              >
                {action.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ) : null}
        {regular.length && destructive.length ? (
          <DropdownMenuSeparator />
        ) : null}
        {destructive.length ? (
          <DropdownMenuGroup>
            {destructive.map((action) => (
              <DropdownMenuItem
                key={action.key}
                variant='destructive'
                disabled={action.disabled}
                onClick={action.onClick}
              >
                {action.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
