import {
  AtSignIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  FileSpreadsheetIcon,
  ReceiptTextIcon,
  ReplyIcon,
  SendIcon,
  Undo2Icon,
  ShieldIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';

import type { Tone } from '#components/tone';

import type { InboxKind, InboxRow } from './rows.js';

/** The tone and icon of a type: Duyệt violet (dv-q8), Việc được giao blue, Nhắc đến magenta, Excel teal, Kế toán cyan, Hệ thống violet, "Đã gửi" lime. */
export function kindIdentity(kind: InboxKind): {
  readonly tone: Tone;
  readonly icon: ReactElement;
} {
  switch (kind) {
    case 'approval':
      return { tone: 'violet', icon: <ClipboardCheckIcon /> };
    case 'work':
      return { tone: 'blue', icon: <ClipboardListIcon /> };
    case 'mention':
      return { tone: 'magenta', icon: <AtSignIcon /> };
    case 'reply':
      return { tone: 'blue', icon: <ReplyIcon /> };
    case 'sent':
      return { tone: 'lime', icon: <SendIcon /> };
    case 'excel':
      return { tone: 'teal', icon: <FileSpreadsheetIcon /> };
    case 'accounting':
      return { tone: 'cyan', icon: <ReceiptTextIcon /> };
    case 'system':
      return { tone: 'violet', icon: <ShieldIcon /> };
  }
}

/**
 * The tile of one row. A notice of an approval's end has an icon of its own though it sits under the "Duyệt" chip
 * (inbox.md rules 22 and 24): a returned document is a rose arrow back, an approved one a green check.
 */
export function rowIdentity(row: InboxRow): {
  readonly tone: Tone;
  readonly icon: ReactElement;
} {
  if (row.result?.outcome === 'returned')
    return { tone: 'rose', icon: <Undo2Icon /> };
  if (row.result?.outcome === 'approved')
    return { tone: 'green', icon: <CheckCircle2Icon /> };
  return kindIdentity(row.kind);
}
