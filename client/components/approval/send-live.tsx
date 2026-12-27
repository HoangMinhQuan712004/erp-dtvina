/**
 * The parts of a new paper that listen to "Gửi đi sẽ qua ai": the strip and the words of the send buttons. Each reads
 * the drawer's store itself, so an answer draws these and never the form around them.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, type ReactElement } from 'react';

import { recall, remember } from '#lib/remembered-answers';

import {
  firstApproverOf,
  sendWording,
  useSend,
  type SendPreview,
  type SendStore,
} from './send-preview.js';
import { SendStrip } from './send-strip.js';

interface Words {
  readonly store: SendStore;
  /** The page's own send button, when it has one. */
  readonly confirm?: { readonly label: string };
  readonly submitLabel: 'submit' | 'confirm' | undefined;
  /** What the button says when the road says nothing else. */
  readonly fallback: string;
  /** Says "cannot send" itself when the road is blocked. */
  readonly refused?: boolean;
}

function useSendName({
  store,
  confirm,
  submitLabel,
  fallback,
  refused,
}: Words): string {
  const { t } = useTranslation();
  const preview: SendPreview | undefined = useSend(store, (from) =>
    from.preview(),
  );
  if (refused && preview?.blocked) return t('docRoad.cannotSend');
  const approver = firstApproverOf(preview);
  // A page's own words stand ("Trả hàng"); the general send words, its own or ours, follow the road these values take.
  const generic =
    confirm?.label === t('approval.submit.submit') ||
    confirm?.label === t('approval.submit.confirm');
  const name =
    confirm && !(generic && preview)
      ? approver
        ? t('docRoad.sendTo', { name: approver })
        : undefined
      : sendWording(t, submitLabel, preview).label;
  return name ?? fallback;
}

export function SendName(props: Words): ReactElement {
  return <>{useSendName(props)}</>;
}

/** The strip's height the last time, per type; 0 for a type whose papers show none. */
const DEFAULT_HEIGHT = 46;

export function LiveSendStrip({
  type,
  send,
  ...words
}: Words & {
  readonly type: string;
  readonly send?: {
    readonly disabled?: boolean;
    readonly onSelect: () => void;
  };
}): ReactElement | null {
  const api = useApiClient();
  const preview = useSend(words.store, (from) => from.preview());
  const pending = useSend(words.store, (from) => from.pending());
  const label = useSendName({ ...words, refused: true });
  const key = `sendStripHeight:${type}`;
  const none =
    preview &&
    !preview.approval &&
    !preview.downstream.some((step) => step.unit);
  if (none) remember(api, key, 0);
  const measure = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return undefined;
      const watch = new ResizeObserver(([entry]) => {
        const height = entry?.borderBoxSize[0]?.blockSize;
        if (height) remember(api, key, height);
      });
      watch.observe(node);
      return () => watch.disconnect();
    },
    [api, key],
  );
  if (!preview) {
    const height = recall<number>(api, key) ?? DEFAULT_HEIGHT;
    // Its place is held while the first answer is on the way, so nothing moves when it arrives.
    return pending && height ? (
      <div
        data-slot='send-strip-wait'
        aria-hidden
        className='shrink-0 rounded-xl border bg-card'
        style={{ height }}
      />
    ) : null;
  }
  return (
    <SendStrip
      boxRef={measure}
      preview={preview}
      send={
        send
          ? {
              label,
              disabled: send.disabled || preview.blocked,
              onSelect: send.onSelect,
            }
          : undefined
      }
    />
  );
}
