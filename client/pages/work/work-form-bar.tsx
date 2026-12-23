/**
 * Over the foot of a form opened from a work item (mockup dv-q17): who made the source, who passed it, who gave the
 * work, who is doing it and where it goes then; with "Trả lại việc" for the person who holds it.
 */
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Undo2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { levelDecidedAt, levelPerson, useDocumentRoad } from '#components/approval/road-model';
import type { WorkItem } from '#components/assignment/model';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { cn } from 'cn';

import { ReturnDialog } from './dialogs.js';
import { stepName, useWorkAction } from './model.js';

interface Node {
  readonly key: string;
  readonly person: { readonly id: string; readonly name: string | null } | null;
  readonly name: string;
  readonly under: string;
  readonly now?: boolean;
}

export function WorkFormBar({ itemId }: { readonly itemId: string }): ReactElement | null {
  const found = useListData<{ data: WorkItem }>(`work/items/${encodeURIComponent(itemId)}`);
  const item = found.data?.data;
  return item ? <Bar item={item} /> : null;
}

function Bar({ item }: { readonly item: WorkItem }): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session } = useAuthentication();
  const action = useWorkAction();
  const [returning, setReturning] = useState(false);
  const { road } = useDocumentRoad(item.source.type, item.source.id, true);
  const day = (at: string | null): string =>
    at
      ? new Date(at).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
      : '';
  const time = (at: string | null): string =>
    at
      ? new Date(at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false })
      : '';
  const round = road?.rounds[0];
  const nodes: Node[] = [];
  if (round?.submitter)
    nodes.push({
      key: 'made',
      person: round.submitter,
      name: round.submitter.name ?? '',
      under: t('workPage.formBar.made'),
    });
  for (const level of round?.levels ?? []) {
    if (level.status !== 'passed' && level.status !== 'carried') continue;
    const person = levelPerson(level);
    nodes.push({
      key: `level:${level.index}`,
      person,
      name: person?.name ?? level.title,
      under: t('workPage.formBar.approved', { date: day(levelDecidedAt(level)) }),
    });
  }
  if (item.assignedBy && item.assignedBy.id !== item.assignee?.id)
    nodes.push({
      key: 'gave',
      person: item.assignedBy,
      name: item.assignedBy.name ?? '',
      under: t('workPage.formBar.gave', { time: time(item.assignedAt) }),
    });
  if (item.assignee)
    nodes.push({
      key: 'doer',
      person: item.assignee,
      name: item.assignee.name ?? '',
      under: stepName(item, t),
      now: true,
    });
  const after = road?.pending ?? [];
  if (after.length)
    nodes.push({
      key: 'after',
      person: null,
      name: [...new Set(after.flatMap((step) => (step.unit ? [step.unit.title] : [])))].join(', '),
      under: [...new Set(after.map((step) => t(step.title)))].join(', '),
    });
  const mine = item.status === 'assigned' && item.assignee?.id === session?.user.id;
  return (
    <div
      data-slot='work-form-bar'
      className='flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-2.5'
    >
      <ol className='flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2'>
        {nodes.map((node, index) => (
          <li key={node.key} className='flex items-center gap-3'>
            {index > 0 ? <span aria-hidden className='h-0.5 w-6 bg-border' /> : null}
            {node.person ? (
              <PersonAvatar id={node.person.id} name={node.person.name} size={24} decorative />
            ) : null}
            <span className='grid leading-[1.125rem]'>
              <b className='text-sm'>{node.name}</b>
              <span
                className={cn(
                  'text-[0.8125rem] text-muted-foreground',
                  node.now && 'text-tone-amber-foreground',
                )}
              >
                {node.under}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <Button
        variant='link'
        type='button'
        className='h-auto p-0'
        onClick={() =>
          void navigate(
            `/records/${encodeURIComponent(item.source.type)}/${encodeURIComponent(item.source.id)}?detailTab=road`,
          )
        }
      >
        {t('workPage.formBar.road')}
      </Button>
      {mine ? (
        <Button
          variant='outline'
          type='button'
          className='!border-border !text-foreground pointer-coarse:min-h-11'
          onClick={() => setReturning(true)}
        >
          <Undo2 aria-hidden />
          {t('workPage.formBar.return')}
        </Button>
      ) : null}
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
            .then((ok) => (ok ? navigate('/work?tab=mine') : undefined));
        }}
      />
    </div>
  );
}
