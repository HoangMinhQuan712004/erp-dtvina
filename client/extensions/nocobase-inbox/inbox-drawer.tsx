import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { useDrawerHeadControls } from '#components/drawer-head';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

import { PaneBody } from './pane-bodies.js';
import type { InboxRow } from './rows.js';

export interface InboxDrawerProps {
  readonly row: InboxRow;
  /** Where closing goes: the page's address without the selection. */
  readonly closeTo: string;
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
  /** Where the row stands in the list the person sees ("1 trên 4"); 0 when it is not in it. */
  readonly position: number;
  readonly total: number;
  readonly onStep: (step: -1 | 1) => void;
  /** The task is already approved and waits out its undo window. */
  readonly approved: boolean;
  readonly onApprove: (
    comment: string,
    andNext: boolean,
    after?: string | Promise<string | undefined>,
  ) => void;
  readonly onRead: (row: InboxRow, read: boolean) => void;
  readonly onDelete: (row: InboxRow) => void;
  /** Whether a decision on the next task exists to move to. */
  readonly canGoNext: boolean;
  /** Once the task is decided: on to the next one, or away. */
  readonly onNext: () => void;
  readonly onClose: () => void;
}

/**
 * What a row opens: the detail in a drawer docked to the right (docs/design/drawer.md), with ‹ › to step through the
 * list, the read and delete actions of the messages behind the row, and the body of what it is about. The address
 * keeps `?approvalTask=`, `?workItem=` or `?item=`, so a link opens the same drawer.
 */
export function InboxDrawer({
  row,
  closeTo,
  ...props
}: InboxDrawerProps): ReactElement {
  const { t } = useTranslation();
  return (
    <RouteDrawer
      bare
      title={row.title}
      description={t('inboxPage.drawer.description')}
      closeTo={closeTo}
      resizeKey='inbox'
    >
      <DrawerBody row={row} {...props} />
    </RouteDrawer>
  );
}

export function DrawerBody({
  row,
  hasPrevious,
  hasNext,
  position,
  total,
  onStep,
  approved,
  onApprove,
  canGoNext,
  onNext,
  onClose,
  onRead,
  onDelete,
}: Omit<InboxDrawerProps, 'closeTo'>): ReactElement {
  const { t } = useTranslation();
  const drawer = useDrawerHeadControls();
  // The drawer reads the same body as the laptop's pane (`PaneBody`, inbox.md rules 21 and 26); only the frame differs:
  // a thin row of icon buttons on top, the title under it across the whole width. Links carry the origin
  // (`useOriginState` in `PaneBody`), so closing the record returns here.
  const bar = (
    <div
      data-slot='inbox-drawer-bar'
      className='-mx-1.5 mb-1 flex items-center gap-0.5'
    >
      {drawer?.start}
      <HeadAction
        label={t('inboxPage.drawer.previous')}
        disabled={!hasPrevious}
        onClick={() => onStep(-1)}
      >
        <ChevronUpIcon />
      </HeadAction>
      <HeadAction
        label={t('inboxPage.drawer.next')}
        disabled={!hasNext}
        onClick={() => onStep(1)}
      >
        <ChevronDownIcon />
      </HeadAction>
      <span className='flex-1' />
      {position > 0 && total > 1 ? (
        <span
          data-testid='inbox-drawer-position'
          className='mr-1 hidden text-xs whitespace-nowrap text-muted-foreground tabular-nums sm:inline'
        >
          {t('inboxPage.drawer.position', { index: position, total })}
        </span>
      ) : null}
      {drawer?.end}
    </div>
  );
  return (
    <PaneBody
      // A task, a work item or a round is read again when another is chosen; a message re-keys on its own.
      key={row.key}
      row={row}
      approved={approved}
      onApprove={onApprove}
      canGoNext={canGoNext}
      onNext={onNext}
      onClose={onClose}
      onRead={onRead}
      onDelete={onDelete}
      bar={bar}
    />
  );
}

function HeadAction({
  label,
  disabled,
  onClick,
  children,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            className='pointer-coarse:size-11'
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side='bottom'>{label}</TooltipContent>
    </Tooltip>
  );
}
