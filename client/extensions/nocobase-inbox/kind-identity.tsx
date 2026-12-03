import {
  AtSignIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  FileSpreadsheetIcon,
  SendIcon,
  ShieldIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';

import type { Tone } from '#components/tone';

import type { InboxKind } from './rows.js';

/** The tone and icon of a type: Duyệt amber, Việc được giao blue, Nhắc đến magenta, Excel teal, Hệ thống violet, "Đã gửi" lime. */
export function kindIdentity(kind: InboxKind): {
  readonly tone: Tone;
  readonly icon: ReactElement;
} {
  switch (kind) {
    case 'approval':
      return { tone: 'amber', icon: <ClipboardCheckIcon /> };
    case 'work':
      return { tone: 'blue', icon: <ClipboardListIcon /> };
    case 'mention':
      return { tone: 'magenta', icon: <AtSignIcon /> };
    case 'sent':
      return { tone: 'lime', icon: <SendIcon /> };
    case 'excel':
      return { tone: 'teal', icon: <FileSpreadsheetIcon /> };
    case 'system':
      return { tone: 'violet', icon: <ShieldIcon /> };
  }
}
