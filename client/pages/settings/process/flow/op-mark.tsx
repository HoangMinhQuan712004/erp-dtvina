import type { ChangeOp } from '@erp2/approval-graph';
import { MinusIcon, PencilIcon, PlusIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

/** The mark before a sentence: + added (green), − removed (red), a pencil for what was changed (amber). */
export function OpMark({ op }: { readonly op: ChangeOp }): ReactElement {
  const Icon =
    op === 'add' ? PlusIcon : op === 'remove' ? MinusIcon : PencilIcon;
  return (
    <Icon
      aria-hidden='true'
      className={cn(
        'mt-0.5 size-4 shrink-0',
        op === 'add' && 'text-(--status-success)',
        op === 'remove' && 'text-destructive',
        op === 'change' && 'text-(--status-warning)',
      )}
    />
  );
}
