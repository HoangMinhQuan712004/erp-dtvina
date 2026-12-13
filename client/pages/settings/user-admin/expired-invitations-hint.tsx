import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Mail, Send } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';

import type { InvitationRow } from './invitations-model.js';

const LATER_KEY = 'users.expiredInvitationsHint.later';

/** "Để sau" lasts the browser session, like the hint over the Users list. */
function postponed(): boolean {
  try {
    return window.sessionStorage.getItem(LATER_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The one hint of the Lời mời tab (03-loi-moi-1440.png): the invitations that expired unanswered, with what a resend
 * does and one button that resends them all. The resend is the Users plugin's own (`resend`, one invitation at a time,
 * new link and 7 more days, the old link stops working); this only calls it for each row the viewer may resend. It names
 * the first two addresses and counts the rest, and is absent when nothing expired or after "Để sau".
 */
export function ExpiredInvitationsHint({
  rows,
  resend,
  onDone,
}: {
  /** The expired invitations the viewer may resend. */
  readonly rows: readonly InvitationRow[];
  /** Resends one invitation by email; resolves to whether the email went out. */
  readonly resend: (row: InvitationRow) => Promise<boolean>;
  readonly onDone: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const toaster = useToaster();
  const [later, setLater] = useState(postponed);
  const [busy, setBusy] = useState(false);
  if (later || rows.length === 0) return null;
  const [first, second] = rows;
  const emails =
    rows.length === 1 || !second
      ? t('usersRedo.expired.namesOne', { a: first?.email })
      : rows.length === 2
        ? t('usersRedo.expired.namesTwo', { a: first?.email, b: second.email })
        : t('usersRedo.expired.namesMore', {
            a: first?.email,
            b: second.email,
            count: rows.length - 2,
          });
  const run = async () => {
    setBusy(true);
    const result: { sent: number; failed: number } = { sent: 0, failed: 0 };
    // One after another: the plugin sends mail per call, and a refusal part-way must not stop the rest.
    for (const row of rows) {
      try {
        if (await resend(row)) result.sent += 1;
        else result.failed += 1;
      } catch {
        result.failed += 1;
      }
    }
    setBusy(false);
    toaster.show({
      type: result.failed ? 'warning' : 'success',
      title: result.failed
        ? t('usersRedo.expired.donePartly', result)
        : t('usersRedo.expired.done', { count: result.sent }),
    });
    onDone();
  };
  return (
    <section
      aria-label={t('usersRedo.hint.eyebrow')}
      data-slot='invitations-expired-hint'
      className='flex gap-3 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) p-4'
    >
      <Mail
        aria-hidden
        className='mt-0.5 size-5 shrink-0 text-(--status-warning)'
      />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <p className='text-xs font-medium text-(--status-warning)'>
          {t('usersRedo.hint.eyebrow')}
        </p>
        <h2 className='text-16 font-semibold'>
          {t('usersRedo.expired.title', { count: rows.length })}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('usersRedo.expired.body', { emails })}
        </p>
        <div className='mt-2 flex flex-wrap items-center gap-2'>
          <Button
            className='pointer-coarse:h-11'
            disabled={busy}
            onClick={() => void run()}
          >
            <Send aria-hidden />
            {t('usersRedo.expired.action', { count: rows.length })}
          </Button>
          <Button
            variant='outline'
            className='pointer-coarse:h-11'
            disabled={busy}
            onClick={() => {
              try {
                window.sessionStorage.setItem(LATER_KEY, '1');
              } catch {
                // Private window: it only lasts until the page reloads.
              }
              setLater(true);
            }}
          >
            {t('usersRedo.hint.later')}
          </Button>
        </div>
      </div>
    </section>
  );
}
