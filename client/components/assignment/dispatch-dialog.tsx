import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Network } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { workRefusal, type WorkCandidates } from './model.js';

/**
 * "Chia cho…" (assignment.md, "Tab Hàng chờ"): the units directly under the one holding the work, each with how it takes
 * work, and its members and dispatchers, each with the unfinished work they hold, so the dispatcher sees the load before
 * picking. One pick gives every selected item; an item someone else moved meanwhile refuses the whole batch.
 */
export function DispatchDialog({
  open,
  onOpenChange,
  unitId,
  itemIds,
  onDone,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly unitId: string;
  readonly itemIds: readonly string[];
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-h-[90dvh] gap-3 overflow-hidden p-0 sm:max-w-md'>
        <DialogHeader className='px-4 pt-4'>
          <DialogTitle>{t('assignment.dispatch.title')}</DialogTitle>
          <DialogDescription>
            {t('assignment.dispatch.description', { count: itemIds.length })}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <Candidates
            unitId={unitId}
            itemIds={itemIds}
            onDone={() => {
              onOpenChange(false);
              onDone();
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Candidates({
  unitId,
  itemIds,
  onDone,
}: {
  readonly unitId: string;
  readonly itemIds: readonly string[];
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  // One operation key per click, reused by its retries: a retried work action runs once (submission.md; assignment.md).
  const submission = useSubmission();
  const list = useListData<{ data: WorkCandidates }>(
    `work/units/${encodeURIComponent(unitId)}/candidates`,
  );
  const data = list.data?.data;
  async function give(to: { userId?: string; unitId?: string }, name: string) {
    if (busy) return;
    setBusy(true);
    try {
      const json = { itemIds, ...to };
      const sent = await submission.run({ json }, (key, signal) =>
        api
          .request({
            path: 'work/items/dispatch',
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) return;
      toaster.show({
        type: 'success',
        title: t('assignment.dispatch.done', { name }),
      });
      onDone();
    } catch (error) {
      settleSubmission(submission, error);
      toaster.show({
        type: 'error',
        title: t(
          isPendingSubmission(error)
            ? PENDING_SUBMISSION_MESSAGE
            : workRefusal(error).key,
        ),
      });
      if (workRefusal(error).reason === 'ITEM_TAKEN') onDone();
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <div className='grid gap-2 px-4 pb-4' aria-busy='true'>
        {list.error ? (
          <p role='alert' className='text-sm text-destructive'>
            {t('assignment.dispatch.failed')}
          </p>
        ) : (
          <>
            <Skeleton className='h-11 w-full' />
            <Skeleton className='h-11 w-full' />
            <Skeleton className='h-11 w-full' />
          </>
        )}
      </div>
    );
  return (
    // The search box is 44px tall on touch: the primitive's group is fixed at 32px, so it is raised from here.
    <Command
      className='rounded-none! border-t pointer-coarse:[&_[data-slot=input-group]]:h-11!'
      loop
    >
      <CommandInput
        className='pointer-coarse:h-11'
        placeholder={t('assignment.dispatch.search')}
        aria-label={t('assignment.dispatch.search')}
      />
      <CommandList className='max-h-[60dvh]'>
        <CommandEmpty>{t('assignment.dispatch.none')}</CommandEmpty>
        {data.units.length ? (
          <CommandGroup heading={t('assignment.dispatch.units')}>
            {data.units.map((unit) => (
              <CommandItem
                key={unit.id}
                value={`unit ${unit.title}`}
                disabled={busy}
                className='min-h-11'
                onSelect={() => void give({ unitId: unit.id }, unit.title)}
              >
                <IconTile icon={Network} tone='teal' size={24} />
                <span className='min-w-0 flex-1 break-words'>{unit.title}</span>
                <span className='shrink-0 text-xs text-muted-foreground'>
                  {t(`assignment.intake.modes.${unit.mode}.title`)}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        <CommandGroup heading={t('assignment.dispatch.people')}>
          {data.people.map((person) => (
            <CommandItem
              key={person.id}
              value={`person ${person.name} ${person.id}`}
              disabled={busy}
              className='min-h-11'
              onSelect={() => void give({ userId: person.id }, person.name)}
            >
              <PersonAvatar
                id={person.id}
                name={person.name}
                size={24}
                decorative
              />
              <span className='grid min-w-0 flex-1'>
                <span className='break-words'>{person.name}</span>
                {person.dispatcher ? (
                  <span className='text-xs text-muted-foreground'>
                    {t('assignment.dispatch.dispatcher')}
                  </span>
                ) : null}
              </span>
              <span
                className='shrink-0 text-xs text-muted-foreground tabular-nums'
                aria-label={t('assignment.dispatch.openCount', {
                  count: person.open,
                })}
              >
                {t('assignment.dispatch.openCount', { count: person.open })}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
