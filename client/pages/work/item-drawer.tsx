/**
 * One piece of work in a drawer (mockup cv-mo-viec): the road of its document from the person who made it to the next
 * department, and what the viewer may do at this point pinned to the bottom.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import {
  itemPath,
  WORK_QUERY,
  type IntakeMode,
  type WorkDetail,
} from '#components/assignment/model';
import { useWorkLinks } from '#components/assignment/use-work-links';
import {
  StepTimeline,
  type TimelineStep,
} from '#components/approval/step-timeline';
import type { ProgressRound } from '#components/approval/model';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { useShownName } from '#components/shown-name';
import { Button } from '#components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
import { Skeleton } from '#components/ui/skeleton';

import { AssigneePicker, type PickerChoice } from './assignee.js';
import { useUnitPeople } from './data.js';
import { ReturnDialog } from './dialogs.js';
import {
  clock,
  workDue,
  goodsText,
  lookOf,
  partyText,
  shortDate,
  shortName,
  useWorkAction,
  stepName,
} from './model.js';
import { MakeButton } from './shared.js';

interface Named {
  readonly id: string;
  readonly name: string | null;
}

interface Road {
  readonly rounds: readonly ProgressRound[];
  readonly work: readonly {
    readonly id: string;
    readonly unit: {
      readonly title: string;
      readonly mode: IntakeMode | null;
    } | null;
  }[];
  readonly next: readonly {
    readonly type: string;
    readonly steps: readonly {
      readonly stepId: string;
      readonly title: string;
      readonly target: { readonly type: string; readonly typeTitle: string };
      readonly unit: { readonly id: string; readonly title: string } | null;
      readonly mode: IntakeMode | null;
    }[];
  }[];
  readonly events: readonly {
    readonly at: string;
    readonly action: string;
    readonly by: Named | null;
  }[];
}

export function ItemDrawer({
  itemId,
  onClose,
  onSplit,
  now,
}: {
  readonly itemId: string | null;
  readonly onClose: () => void;
  readonly onSplit: (itemId: string, unitId: string) => void;
  readonly now: number;
}): ReactElement {
  return (
    <Sheet
      open={itemId !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
    >
      <SheetContent
        side='right'
        className='w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[600px]'
      >
        {itemId ? (
          <Body
            key={itemId}
            itemId={itemId}
            onClose={onClose}
            onSplit={onSplit}
            now={now}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Body({
  itemId,
  onClose,
  onSplit,
  now,
}: {
  readonly itemId: string;
  readonly onClose: () => void;
  readonly onSplit: (itemId: string, unitId: string) => void;
  readonly now: number;
}): ReactElement {
  const shownName = useShownName();
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const links = useWorkLinks();
  const action = useWorkAction();
  const detail = useQuery({
    queryKey: [...WORK_QUERY, 'item', itemId],
    queryFn: ({ signal }) =>
      api.request<{ data: WorkDetail }>({ path: itemPath(itemId), signal }),
    retry: false,
  });
  const item = detail.data?.data;
  const road = useQuery({
    queryKey: [...WORK_QUERY, 'road', item?.source.type, item?.source.id],
    queryFn: ({ signal }) =>
      api.request<{ data: Road }>({
        path: `work/route/${encodeURIComponent(item!.source.type)}/${encodeURIComponent(item!.source.id)}`,
        signal,
      }),
    enabled: Boolean(item),
    retry: false,
  }).data?.data;
  const [chosen, setChosen] = useState<PickerChoice | null>(null);
  const [returning, setReturning] = useState(false);
  const canDispatch = Boolean(item?.actions.dispatch);
  const canReassign = Boolean(item?.actions.reassign);
  const people = useUnitPeople(
    item?.unit?.id ?? null,
    canDispatch || canReassign,
  );

  if (detail.isError)
    return (
      <SheetHeader className='p-6'>
        <SheetTitle>{t('workPage.drawer.failed')}</SheetTitle>
        <SheetDescription>{t('workPage.drawer.gone')}</SheetDescription>
      </SheetHeader>
    );
  if (!item)
    return (
      <div className='grid gap-3 p-6' aria-busy='true'>
        <SheetTitle className='sr-only'>
          {t('workPage.drawer.loading')}
        </SheetTitle>
        <Skeleton className='h-10 w-2/3' />
        <Skeleton className='h-20 w-full' />
        <Skeleton className='h-20 w-full' />
      </div>
    );

  const look = lookOf(item.stepId);
  const work = stepName(item, t);
  const party = partyText(item, t);
  const goods = goodsText(item, t, i18n.language).main;
  const sourceType = t(item.source.typeTitle, {
    defaultValue: item.source.type,
  });
  const lower = (value: string) => value.toLocaleLowerCase(i18n.language);
  const open = item.status === 'queued' || item.status === 'assigned';
  const due = open ? workDue(item, t, now) : null;
  const moment = (iso: string) => `${shortDate(iso)}, ${clock(iso)}`;
  const me = item.actions.giveBack;

  const round = road?.rounds[0];
  const approvers = [
    ...new Set(
      (round?.levels ?? []).flatMap((level) =>
        level.tasks
          .filter((task) => task.status === 'approved' && task.assignee)
          .map((task) => task.assignee!.name),
      ),
    ),
  ];
  const held = road?.work.find((entry) => entry.id === item.id);
  const mode = held?.unit?.mode ?? null;
  const unitTitle = item.unit?.title ?? held?.unit?.title;
  const returnedAt = [...(road?.events ?? [])]
    .reverse()
    .find((event) => event.action === 'work.return')?.at;
  const least = people
    ? people.find(
        (one) => one.id !== item.returnedBy?.id && one.role !== 'head',
      )
    : undefined;
  const choice =
    chosen ??
    (least ? { userId: least.id, name: least.name, self: false } : null);

  const give = async (picked: PickerChoice) => {
    const reassign = item.status === 'assigned';
    const ok = await action.send(
      `give:${item.id}`,
      `${picked.userId}:${item.updatedAt}`,
      picked.self && !reassign
        ? 'work/items/selfAssign'
        : 'work/items/dispatch',
      picked.self && !reassign
        ? { itemIds: [item.id] }
        : { itemIds: [item.id], userId: picked.userId, reassign },
    );
    if (ok) {
      toaster.show({
        type: 'success',
        title: picked.self
          ? t('workPage.toast.self')
          : t('workPage.toast.gave', { name: picked.name }),
      });
      onClose();
    }
  };

  const avatar = (person: Named) => (
    <PersonAvatar
      id={person.id}
      name={person.name ?? '?'}
      size={32}
      decorative
    />
  );

  const steps: TimelineStep[] = [];
  steps.push({
    key: 'source',
    state: 'done',
    lead: round?.submitter ? (
      avatar(round.submitter)
    ) : (
      <IconTile icon={look.icon} tone={look.tone} size={32} />
    ),
    over: (
      <>
        {sourceType}{' '}
        <Link
          className='font-semibold text-primary underline-offset-4 hover:underline'
          to={links.record(
            item.source.type,
            item.source.id,
            item.source.number,
          )}
        >
          {item.source.number}
        </Link>
      </>
    ),
    name: shownName(round?.submitter) || undefined,
    under: approvers.length
      ? t('workPage.drawer.approvedBy', { name: approvers.join(', ') })
      : undefined,
    word: round?.endedAt
      ? t('workPage.drawer.approvedAt', { time: moment(round.endedAt) })
      : undefined,
  });
  if (unitTitle)
    steps.push({
      key: 'unit',
      state: 'done',
      lead: <IconTile icon={Building2} tone='teal' size={32} />,
      over: t('workPage.drawer.arrived', {
        source: sourceType,
        work: lower(work),
      }),
      name: unitTitle,
      under: mode
        ? t('workPage.drawer.how', { mode: t(`workPage.modes.${mode}`) })
        : undefined,
      word: moment(item.arrivedAt),
    });
  if (item.note && item.returnedBy)
    steps.push({
      key: 'returned',
      state: 'rejected',
      lead: avatar(item.returnedBy),
      over: canDispatch ? t('workPage.drawer.youGave') : undefined,
      name: item.returnedBy.name,
      under: t('workPage.drawer.returnedReason', { reason: item.note }),
      word: returnedAt
        ? t('workPage.drawer.returnedAt', { time: clock(returnedAt) })
        : undefined,
    });
  if (item.status === 'queued')
    steps.push(
      canDispatch
        ? {
            key: 'now',
            state: 'current',
            over: t('workPage.drawer.assignTo'),
            word: t('workPage.drawer.waitingYou'),
            children: item.unit ? (
              <div className='pt-2 pb-1'>
                <AssigneePicker
                  unitId={item.unit.id}
                  assignee={
                    choice ? { id: choice.userId, name: choice.name } : null
                  }
                  returnedById={item.returnedBy?.id}
                  onPick={setChosen}
                  className='border-2 border-primary bg-card'
                />
              </div>
            ) : null,
          }
        : {
            key: 'now',
            state: 'current',
            over: t('workPage.drawer.waitingDispatch'),
          },
    );
  else if (item.assignee)
    steps.push({
      key: 'now',
      state: item.status === 'done' ? 'done' : 'current',
      lead: avatar(item.assignee),
      over: item.assignedBy
        ? item.assignedBy.id === item.assignee.id
          ? t('workPage.drawer.tookIt')
          : t('workPage.drawer.gave', { name: item.assignedBy.name })
        : t('workPage.drawer.machineGave'),
      name: item.assignee.name,
      under: item.assignedAt
        ? t('workPage.drawer.assigned', { time: moment(item.assignedAt) })
        : undefined,
      word:
        item.status === 'done'
          ? t('workPage.drawer.done')
          : t('workPage.drawer.doing'),
      children:
        canReassign && item.unit ? (
          <div className='pt-2 pb-1'>
            <AssigneePicker
              unitId={item.unit.id}
              assignee={item.assignee}
              disabled={action.busy}
              onPick={(picked) => void give(picked)}
              className='border bg-card'
            />
          </div>
        ) : null,
    });
  for (const step of road?.next.find((entry) => entry.type === item.target.type)
    ?.steps ?? [])
    steps.push({
      key: `next:${step.stepId}`,
      state: 'later',
      lead: (
        <IconTile
          icon={lookOf(step.stepId).icon}
          tone={lookOf(step.stepId).tone}
          size={32}
        />
      ),
      over: t('workPage.drawer.then', {
        doc: lower(
          t(item.target.typeTitle, { defaultValue: item.target.type }),
        ),
        work: lower(t(step.title, { defaultValue: step.title })),
      }),
      name: step.unit?.title,
      under: step.mode
        ? t('workPage.drawer.how', { mode: t(`workPage.modes.${step.mode}`) })
        : undefined,
    });

  const primary = 'min-h-10 px-5 font-semibold pointer-coarse:min-h-11';
  const buttons: ReactNode[] = [];
  if (canDispatch && item.status === 'queued') {
    if (item.splitLines && item.unit)
      buttons.push(
        <Button
          key='split'
          variant='outline'
          className={primary}
          onClick={() => onSplit(item.id, item.unit!.id)}
        >
          {t('workPage.actions.splitLines')}
        </Button>,
      );
    buttons.push(
      <Button
        key='give'
        className={primary}
        disabled={!choice || action.busy}
        onClick={() => void give(choice!)}
      >
        {choice
          ? t('workPage.actions.giveNamed', { name: shortName(choice.name) })
          : t('workPage.actions.giveTo')}
      </Button>,
    );
  } else if (item.actions.claim)
    buttons.push(
      <Button
        key='claim'
        className={primary}
        disabled={action.busy}
        onClick={() =>
          void action.send(
            `claim:${item.id}`,
            item.updatedAt,
            `work/items/${item.id}/claim`,
            {},
            t('workPage.toast.claimed'),
          )
        }
      >
        {t('workPage.actions.claim')}
      </Button>,
    );
  if (me)
    buttons.push(
      <Button
        key='return'
        variant='outline'
        className={primary}
        onClick={() => setReturning(true)}
      >
        {t('workPage.actions.giveBack')}
      </Button>,
    );
  // The person who hands work out gives it, they do not make it here (dv-q16); taking it on brings the button back.
  if (item.actions.create && !(canDispatch && !me))
    buttons.push(
      <MakeButton
        key='make'
        item={item}
        variant='default'
        className='min-h-10 px-5'
      />,
    );

  return (
    <>
      <SheetHeader className='flex-row items-center gap-3 border-b px-5.5 py-4 pr-14'>
        <IconTile icon={look.icon} tone={look.tone} size={40} />
        <div className='min-w-0 flex-1'>
          <SheetTitle className='truncate text-lg leading-6 font-bold'>
            {[work, party].filter(Boolean).join(', ')}
          </SheetTitle>
          <SheetDescription className='truncate text-[0.8125rem]'>
            {goods}
          </SheetDescription>
        </div>
        {due?.late ? (
          <span className='shrink-0 rounded-md bg-tone-rose-surface px-2.5 py-1 font-semibold text-tone-rose-foreground'>
            {due.text}
          </span>
        ) : null}
      </SheetHeader>
      <div className='min-h-0 flex-1 overflow-y-auto px-5.5 py-4.5'>
        <StepTimeline steps={steps} />
      </div>
      <SheetFooter className='mt-0 flex-row flex-wrap items-center gap-2.5 border-t px-5.5 py-3.5'>
        <Button
          variant='outline'
          // On a phone the three do not fit one row: the source takes its own.
          className={`${primary} max-sm:w-full`}
          nativeButton={false}
          render={
            <Link
              to={links.record(
                item.source.type,
                item.source.id,
                item.source.number,
              )}
            />
          }
        >
          {t('workPage.drawer.openSource', { type: lower(sourceType) })}
        </Button>
        <div className='ml-auto flex flex-wrap justify-end gap-2.5 max-sm:w-full'>
          {buttons}
        </div>
      </SheetFooter>
      <ReturnDialog
        open={returning}
        busy={action.busy}
        onClose={() => setReturning(false)}
        onConfirm={(reason) => {
          setReturning(false);
          void action
            .send(
              `return:${item.id}`,
              item.updatedAt,
              `work/items/${item.id}/return`,
              { reason },
              t('workPage.toast.returned'),
            )
            .then((ok) => (ok ? onClose() : undefined));
        }}
      />
    </>
  );
}
