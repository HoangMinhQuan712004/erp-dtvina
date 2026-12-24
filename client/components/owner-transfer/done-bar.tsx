import { useTranslation } from '@nocobase/i18n/client';
import { Check, Undo2 } from 'lucide-react';
import { useEffect, useSyncExternalStore, type ReactElement } from 'react';
import { createPortal } from 'react-dom';

import { showTransferDone, subscribeTransferDone, transferDone } from './done-store.js';

/** How long the bar, and with it "Hoàn tác", stays. */
const STAY_MS = 10_000;

/** The dark bar at the bottom centre after a transfer (mock `cn-3-xong`): what moved, to whom, and "Hoàn tác". */
export function TransferDoneBar(): ReactElement | null {
  const { t } = useTranslation();
  const done = useSyncExternalStore(subscribeTransferDone, transferDone);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => showTransferDone(undefined), STAY_MS);
    return () => clearTimeout(timer);
  }, [done]);
  if (!done) return null;
  return createPortal(
    <div
      role='status'
      data-slot='transfer-done'
      className='fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-60 flex w-max max-w-[min(46rem,calc(100vw-1.5rem))] -translate-x-1/2 items-center gap-3 rounded-[12px] border border-transparent bg-foreground py-2 pr-2 pl-3.5 text-sm text-background shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 dark:border-border dark:bg-popover dark:text-popover-foreground'
    >
      <span className='grid size-5.5 shrink-0 place-items-center rounded-[6px] bg-(--tone-green) text-white'>
        <Check className='size-3.5' strokeWidth={3} aria-hidden />
      </span>
      <span className='min-w-0'>{done.text}</span>
      {done.undo ? (
        <button
          type='button'
          onClick={() => {
            const { undo } = done;
            showTransferDone(undefined);
            undo?.();
          }}
          className='inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] bg-background/15 px-3 font-semibold outline-none hover:bg-background/25 focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-muted dark:hover:bg-hover pointer-coarse:h-11'
        >
          <Undo2 className='size-4' aria-hidden />
          {t('ownerTransfer.undo')}
        </button>
      ) : null}
    </div>,
    document.body,
  );
}
