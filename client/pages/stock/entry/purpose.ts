import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine } from 'lucide-react';

import type { Tone } from '#components/tone';

import type { EntryPurpose } from '../voucher-config.js';

/** The tile of a stock entry follows its purpose: in ↓ green, out ↑ orange, transfer ⇆ teal (docs/design/kho-ui.md, mục 1). */
export const PURPOSE_ICON = {
  materialReceipt: ArrowDownToLine,
  materialIssue: ArrowUpFromLine,
  materialTransfer: ArrowLeftRight,
} as const;

export const PURPOSE_TONE: Record<EntryPurpose, Tone> = {
  materialReceipt: 'green',
  materialIssue: 'orange',
  materialTransfer: 'teal',
};

export const iconOf = (purpose: string) => PURPOSE_ICON[purpose as EntryPurpose] ?? ArrowLeftRight;
export const toneOf = (purpose: string): Tone => PURPOSE_TONE[purpose as EntryPurpose] ?? 'teal';
