import { Popover as PopoverPrimitive } from '@base-ui/react/popover';
import { useState, useRef, type ReactElement } from 'react';
import { cn } from 'cn';

import { useIsMobile } from '#hooks/use-mobile';

import { DocumentsCheck } from './docs-check.js';
import type { OwnerCandidate, TransferRecord } from './model.js';
import { PeopleList, PersonSearch } from './people-list.js';
import { OwnerTransferDialog } from './transfer-dialog.js';
import { useOwnerImpact } from './use-impact.js';
import { useOwnerTransfer } from './use-transfer.js';
import { useTransferWords } from './use-words.js';

/**
 * The small box under a name: the person holding one record, and a click on another hands it over at once, no question
 * asked (mock `cn-1-bam-ten`). Anchored to the thing that was clicked, 330px wide; on a phone the same choice is the
 * sheet from the bottom. The box under the people offers "Chuyển cả 3 báo giá đang mở" when the record has some.
 */
export function OwnerPopover({
  type,
  record,
  ownerName,
  anchor,
  onClose,
  onDone,
}: {
  readonly type: string;
  readonly record: TransferRecord;
  /** The holder's name, for the phone's sheet. */
  readonly ownerName?: string;
  readonly anchor: HTMLElement | null;
  readonly onClose: () => void;
  /** After the owner changed (and the box closed): the page reads the record again. */
  readonly onDone?: () => void;
}): ReactElement | null {
  const phone = useIsMobile();
  if (phone)
    return (
      <OwnerTransferDialog
        type={type}
        rows={[record]}
        ownerNames={record.ownerId && ownerName ? { [record.ownerId]: ownerName } : {}}
        onClose={onClose}
        {...(onDone ? { onDone } : {})}
      />
    );
  return (
    <Surface type={type} record={record} anchor={anchor} onClose={onClose} onDone={onDone} />
  );
}

function Surface({
  type,
  record,
  anchor,
  onClose,
  onDone,
}: {
  readonly type: string;
  readonly record: TransferRecord;
  readonly anchor: HTMLElement | null;
  readonly onClose: () => void;
  readonly onDone: (() => void) | undefined;
}): ReactElement {
  const words = useTransferWords(type);
  const [search, setSearch] = useState('');
  const [moveDocs, setMoveDocs] = useState(true);
  const impact = useOwnerImpact(type, [record.id]);
  const transfer = useOwnerTransfer(type);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  async function pick(person: OwnerCandidate): Promise<void> {
    if (person.id === record.ownerId || transfer.busy) {
      if (person.id === record.ownerId) onClose();
      return;
    }
    const done = await transfer.run({
      ids: [record.id],
      label: record.name || record.code,
      owner: { id: person.id, name: person.name },
      withDocuments: moveDocs && !!impact && Object.keys(impact.totals).length > 0,
      noun: words.noun,
    });
    if (done) {
      onClose();
      onDone?.();
    }
  }

  return (
    <PopoverPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          anchor={anchor}
          align='start'
          side='bottom'
          sideOffset={4}
          collisionPadding={12}
          className='isolate z-50'
        >
          <PopoverPrimitive.Popup
            data-slot='owner-popover'
            initialFocus={input}
            className={cn(
              'flex max-h-(--available-height) w-[min(330px,calc(100vw-1.5rem))] flex-col rounded-[13px] bg-popover p-2 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-hidden',
              'origin-(--transform-origin) duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
            )}
          >
            <PersonSearch
              value={search}
              onChange={setSearch}
              inputRef={input}
              onArrowDown={() =>
                list.current?.querySelector<HTMLElement>('[data-person]')?.focus()
              }
            />
            <div className='mt-0.5 max-h-[min(360px,50dvh)] min-h-0 flex-1 overflow-y-auto'>
              <PeopleList
                type={type}
                search={search}
                held={words.held}
                currentOwnerId={record.ownerId}
                onPick={(person) => void pick(person)}
                listRef={list}
              />
            </div>
            {transfer.problem ? (
              <p role='alert' className='px-2.5 pt-2 text-sm text-destructive'>
                {transfer.problem}
              </p>
            ) : null}
            {impact && Object.keys(impact.totals).length ? (
              <div className='-mx-2 mt-1.5 border-t px-4.5 pt-2.5 pb-1.5'>
                <DocumentsCheck totals={impact.totals} checked={moveDocs} onChange={setMoveDocs} />
              </div>
            ) : null}
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
