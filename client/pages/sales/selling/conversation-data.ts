import { useInboxUnreadCount } from '@nocobase/app-plugin-notification-in-app/client/inbox';
import { useEffect, useRef } from 'react';

import { useListData } from '#hooks/use-list-data';

import { QUOTATION_KEY } from './config.js';

/** What `GET /api/sales/quotations/:id/conversation` answers (`server/sales/quotation-conversation.ts`). */
export interface MailContent {
  readonly id: string;
  readonly subject: string | null;
  readonly body: string | null;
  readonly full: string | null;
  readonly fileName: string | null;
  readonly attachments: readonly {
    readonly index: number;
    readonly name: string;
    readonly size: number;
    readonly kept: boolean;
  }[];
}

export interface Letter {
  readonly id: string;
  readonly direction: 'out' | 'in';
  readonly kind: 'quotation' | 'answer' | 'reply';
  readonly status: 'sending' | 'sent' | 'failed' | 'received' | 'auto';
  readonly error: string | null;
  readonly at: string;
  readonly address: string;
  readonly name: string | null;
  readonly senderName: string | null;
  readonly mine: boolean;
  readonly unread: boolean;
  readonly line: string | null;
  readonly files: number;
  /** Set on a letter of a quotation this one replaces. */
  readonly number?: string;
}

export interface Conversation {
  readonly quotation: {
    readonly id: string;
    readonly number: string;
    readonly customer: string;
    readonly currency: string;
    readonly base: string;
    readonly total: number | null;
  };
  readonly priced: boolean;
  readonly viewer: string;
  readonly can: {
    readonly reply: boolean;
    readonly order: boolean;
    readonly lose: boolean;
    readonly requote: boolean;
  };
  readonly items: {
    readonly name: string;
    readonly qty: number;
    readonly uom: string;
    readonly rate: number;
    readonly more: number;
  } | null;
  readonly letters: readonly Letter[];
  readonly opened: MailContent | null;
}

export const base = (quotationId: string): string =>
  `sales/quotations/${encodeURIComponent(quotationId)}`;

/**
 * The conversation, read once; read again when something is written, when a message reaches the Hộp thư (the customer
 * may have answered) and, a few times, while a letter is still on its way.
 */
export function useConversation(quotationId: string, mail?: string) {
  const read = useListData<{ data: Conversation }>(
    `${base(quotationId)}/conversation${mail ? `?mail=${encodeURIComponent(mail)}` : ''}`,
    { keepPreviousData: true, scopes: [`documents/${QUOTATION_KEY}`] },
  );
  const { reload } = read;
  const unread = useInboxUnreadCount().data;
  const seen = useRef(unread);
  useEffect(() => {
    if (seen.current !== undefined && unread !== seen.current) reload();
    seen.current = unread;
  }, [unread, reload]);
  const data = read.data?.data;
  const onItsWay = data?.letters.some((one) => one.status === 'sending');
  const looks = useRef(0);
  useEffect(() => {
    if (!onItsWay) {
      looks.current = 0;
      return undefined;
    }
    if (looks.current >= 10) return undefined;
    const timer = window.setTimeout(() => {
      looks.current += 1;
      if (document.visibilityState === 'visible') reload();
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [onItsWay, data, reload]);
  return { data, error: read.error, reload };
}

/** The customer's latest words, shown on top of "Báo mất". */
export interface LostWords {
  readonly text: string;
  readonly name: string;
  readonly at: string;
}
