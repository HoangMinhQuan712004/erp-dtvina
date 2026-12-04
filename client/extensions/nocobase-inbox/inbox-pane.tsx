import { useTranslation } from '@nocobase/i18n/client';
import { InboxIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import { Kbd } from '#components/ui/kbd';

import type { InboxDrawerProps } from './inbox-drawer.js';
import { PaneBody } from './pane-bodies.js';
import type { InboxRow } from './rows.js';
import { capCount } from './use-inbox-data.js';

export interface InboxPaneProps extends Omit<
  InboxDrawerProps,
  'row' | 'closeTo' | 'onGo'
> {
  /** The selected row; null shows the summary. */
  readonly row: InboxRow | null;
  readonly onGo: (row: InboxRow, to: string) => void;
  /** Rows waiting on the viewer and unread messages, for the summary (undefined while unknown). */
  readonly todo: number | undefined;
  readonly unread: number | undefined;
}

/**
 * The reading pane of the two-column Inbox (laptop and wider, inbox.md rules 19 and 21): the content of whatever the
 * selected row is about in the v3 frame (`pane-bodies.tsx`), or, with no row selected, a short summary instead of an
 * empty box.
 */
export function InboxPane({
  row,
  todo,
  unread,
  ...props
}: InboxPaneProps): ReactElement {
  if (!row) return <PaneSummary todo={todo} unread={unread} />;
  return (
    <PaneBody
      // A task, a work item or a round is read again when another is chosen; a message re-keys on its own.
      key={row.key}
      row={row}
      {...props}
    />
  );
}

function PaneSummary({
  todo,
  unread,
}: {
  readonly todo: number | undefined;
  readonly unread: number | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid='inbox-pane-summary'
      className='grid h-full place-items-center overflow-y-auto p-8'
    >
      <div className='grid w-full max-w-md justify-items-center gap-5 text-center'>
        <span
          aria-hidden='true'
          className='inline-flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground [&_svg]:size-7'
        >
          <InboxIcon />
        </span>
        <div className='grid gap-1.5'>
          <h2 className='font-heading text-lg font-semibold'>
            {t('inboxPage.pane.emptyTitle')}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('inboxPage.pane.emptyHint')}
          </p>
        </div>
        {todo !== undefined || unread !== undefined ? (
          <dl className='grid w-full grid-cols-2 gap-3'>
            <div className='grid gap-0.5 rounded-lg border p-3'>
              <dt className='text-xs text-muted-foreground'>
                {t('inboxPage.pane.todo')}
              </dt>
              <dd
                data-testid='inbox-pane-todo'
                className='text-2xl font-semibold tabular-nums'
              >
                {todo === undefined ? '' : capCount(todo)}
              </dd>
            </div>
            <div className='grid gap-0.5 rounded-lg border p-3'>
              <dt className='text-xs text-muted-foreground'>
                {t('inboxPage.pane.unread')}
              </dt>
              <dd
                data-testid='inbox-pane-unread'
                className='text-2xl font-semibold tabular-nums'
              >
                {unread === undefined ? '' : capCount(unread)}
              </dd>
            </div>
          </dl>
        ) : null}
        <ul className='grid w-full gap-2 text-left text-sm text-muted-foreground'>
          {(
            [
              [['J', 'K'], 'move'],
              [['Enter'], 'open'],
              [['E'], 'approve'],
              [['U'], 'toggleRead'],
            ] as const
          ).map(([keys, label]) => (
            <li key={label} className='flex items-center gap-2'>
              <span className='flex shrink-0 gap-1'>
                {keys.map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
              </span>
              {t(`inboxPage.keys.${label}`)}
            </li>
          ))}
          <li className='flex items-center gap-2'>
            <Kbd>?</Kbd>
            {t('inboxPage.shortcuts.menu')}
          </li>
        </ul>
      </div>
    </div>
  );
}
