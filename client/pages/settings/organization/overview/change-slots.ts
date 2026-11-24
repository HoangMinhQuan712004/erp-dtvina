import {
  ArchiveIcon,
  ArrowRightLeftIcon,
  Building2Icon,
  InboxIcon,
  NetworkIcon,
  PencilIcon,
  RotateCcwIcon,
  StarIcon,
  Trash2Icon,
  Undo2Icon,
  UserMinusIcon,
  UserPlusIcon,
  type LucideIcon,
} from 'lucide-react';
import { createElement, Fragment, type ReactNode } from 'react';

import type { Tone } from '#components/tone';

/** The pieces of an organisation change line beside its words (`change-words.tsx`), kept apart for fast refresh. */

/** People a line names before "và n người khác". */
export const LINE_PEOPLE = 3;

/** Fields of a unit an edit line names before "và n trường khác". */
export const LINE_FIELDS = 2;

/** Marks a name's place in a translated sentence; control characters never occur in a name. */
export const SLOT = (key: string) => `\u0001${key}\u0001`;

/** Puts the parts back into a sentence translated with `SLOT` placeholders, so word order stays the language's. */
export function fillSlots(
  text: string,
  parts: Readonly<Record<string, ReactNode>>,
): ReactNode {
  return text
    .split('\u0001')
    .map((part, index) =>
      index % 2 === 0
        ? part
        : createElement(Fragment, { key: part }, parts[part]),
    );
}

/** The kind of a change, as an icon and a tone: the list reads by kind at a glance (owner's review rule 3). */
export const CHANGE_ICONS: Readonly<
  Record<string, { readonly icon: LucideIcon; readonly tone: Tone }>
> = {
  'org.memberTransfer': { icon: ArrowRightLeftIcon, tone: 'blue' },
  'org.memberTransferUndo': { icon: Undo2Icon, tone: 'slate' },
  'org.memberAdd': { icon: UserPlusIcon, tone: 'green' },
  'org.memberRemove': { icon: UserMinusIcon, tone: 'rose' },
  'org.primarySet': { icon: StarIcon, tone: 'amber' },
  'org.unitCreate': { icon: Building2Icon, tone: 'teal' },
  'org.unitUpdate': { icon: PencilIcon, tone: 'violet' },
  'org.unitMove': { icon: NetworkIcon, tone: 'cyan' },
  'org.unitActivate': { icon: RotateCcwIcon, tone: 'teal' },
  'org.unitDeactivate': { icon: ArchiveIcon, tone: 'slate' },
  'org.unitDelete': { icon: Trash2Icon, tone: 'rose' },
  'org.intake': { icon: InboxIcon, tone: 'orange' },
};
