import { useTranslation } from '@nocobase/i18n/client';
import { Check, Plus, Search } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { type Choice } from '#components/approval/choice-select';
import { IconTile } from '#components/icon-tile';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import { foldSearchText } from '#lib/search-text';
import { cn } from '#lib/utils';

import { ApproverField } from './approver-field.js';
import { stepLabel } from './design-step-model.js';
import { APPROVER_VISUAL, useApproverEnv } from './approver-model.js';
import { useRoleHints } from './design-api.js';
import {
  draftProblems,
  newGroup,
  replaceAt,
  type FlowLevel,
  type FlowSource,
} from './flow-model.js';
import type { EditorContext } from './flow-parts.js';

type Env = ReturnType<typeof useApproverEnv>;

const hoursOf = (days: number): number => Math.max(1, Math.round(days * 24));

/**
 * One step's editor in its popover (v3/03): who approves, how many must agree, the deadline and the reminder, whether
 * people may add or hand over, and who it is today. Save puts the step in the draft; nothing is sent to the server
 * until the drawer's "Lưu luồng".
 */
export function StepEditor({
  level,
  isNew,
  env,
  typeKey,
  today,
  onSave,
  onRemove,
  onClose,
}: {
  readonly level: FlowLevel;
  readonly isNew: boolean;
  readonly env: Env;
  readonly typeKey: string;
  /** The people who approve this step today for the sample document, when it takes this lane. */
  readonly today: readonly { id: string; name: string | null }[] | null;
  readonly onSave: (level: FlowLevel) => void;
  readonly onRemove?: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<FlowLevel>(() =>
    level.groups.length ? level : { ...level, groups: [newGroup()] },
  );
  const [tried, setTried] = useState(false);
  const group = draft.groups[0] ?? newGroup();
  const source: FlowSource = group.sources[0] ?? { kind: 'head', level: 1 };
  const prepared: FlowLevel = {
    ...draft,
    title: stepLabel({ ...draft, title: '' }, env, t) || draft.title,
  };
  const problems = draftProblems(
    { title: 'x', definition: { conditions: [], levels: [prepared] } },
    true,
  );
  const context: EditorContext = {
    fields: env.fields,
    roles: env.roles,
    names: env.names,
    typeKey,
    readOnly: false,
    problem: (path) => (tried ? problems[path] : undefined),
  };
  const setGroup = (next: typeof group) =>
    setDraft({ ...draft, groups: replaceAt(draft.groups, 0, next) });
  const dueDays = draft.dueAfterHours
    ? Math.max(1, Math.round(draft.dueAfterHours / 24))
    : null;
  const remindDays = draft.remindAfterHours
    ? Math.max(1, Math.round(draft.remindAfterHours / 24))
    : null;
  const dayInput = (
    id: string,
    value: number | null,
    onValue: (days: number | null) => void,
    label: string,
  ) => (
    <div className='flex items-center gap-2'>
      <Switch
        checked={value !== null}
        aria-label={label}
        onCheckedChange={(checked) => onValue(checked ? 3 : null)}
      />
      {value !== null ? (
        <Input
          id={id}
          type='number'
          min={1}
          max={365}
          inputMode='numeric'
          aria-label={label}
          className='h-9 w-20 text-right pointer-coarse:min-h-11'
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next) && next >= 1)
              onValue(Math.min(365, Math.round(next)));
          }}
        />
      ) : null}
      {value !== null ? (
        <span className='text-sm text-muted-foreground'>
          {t('quyTrinh7.step.days')}
        </span>
      ) : null}
    </div>
  );
  return (
    <div className='grid gap-3 text-sm'>
      <ApproverField
        source={source}
        onChange={(next) =>
          setDraft({
            ...draft,
            groups: replaceAt(draft.groups, 0, {
              ...group,
              sources: [next, ...group.sources.slice(1)],
            }),
          })
        }
        context={context}
        path='levels.0.groups.0.sources.0'
      />
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
        <span className='font-medium'>{t('quyTrinh7.step.needs')}</span>
        <SegmentedButtons
          value={group.mode === 'all' ? 'all' : 'one'}
          ariaLabel={t('quyTrinh7.step.needs')}
          onChange={(mode) => setGroup({ ...group, mode })}
          options={[
            { value: 'one', label: t('quyTrinh5.step.onePerson') },
            { value: 'all', label: t('quyTrinh5.step.everyone') },
          ]}
        />
      </div>
      <div className='grid gap-2 border-t pt-3'>
        <div className='flex min-h-9 items-center justify-between gap-3'>
          <Label htmlFor='step-due'>{t('quyTrinh7.step.due')}</Label>
          {dayInput(
            'step-due',
            dueDays,
            (days) =>
              setDraft({
                ...draft,
                dueAfterHours: days === null ? null : hoursOf(days),
                ...(days === null
                  ? { onOverdue: 'none' as const, remindAfterHours: null }
                  : {}),
              }),
            t('quyTrinh7.step.due'),
          )}
        </div>
        <div className='flex min-h-9 items-center justify-between gap-3'>
          <Label htmlFor='step-remind'>{t('quyTrinh7.step.remind')}</Label>
          {dayInput(
            'step-remind',
            remindDays,
            (days) =>
              setDraft({
                ...draft,
                remindAfterHours: days === null ? null : hoursOf(days),
              }),
            t('quyTrinh7.step.remind'),
          )}
        </div>
        <div className='flex min-h-9 items-center justify-between gap-3'>
          <Label htmlFor='step-add'>{t('quyTrinh7.step.allowAdd')}</Label>
          <Switch
            id='step-add'
            checked={draft.allowAdd}
            onCheckedChange={(allowAdd) => setDraft({ ...draft, allowAdd })}
          />
        </div>
        <div className='flex min-h-9 items-center justify-between gap-3'>
          <Label htmlFor='step-transfer'>
            {t('quyTrinh7.step.allowTransfer')}
          </Label>
          <Switch
            id='step-transfer'
            checked={draft.allowTransfer}
            onCheckedChange={(allowTransfer) =>
              setDraft({ ...draft, allowTransfer })
            }
          />
        </div>
      </div>
      {today ? (
        <p className='flex min-h-9 items-center gap-2 rounded-md bg-muted/60 px-3 py-1.5'>
          <Check
            aria-hidden
            className='size-4 shrink-0 text-(--status-success)'
          />
          {today.length
            ? t('quyTrinh7.step.today', {
                names: today.map((p) => p.name ?? '').join(', '),
              })
            : t('quyTrinh7.step.todayNobody')}
        </p>
      ) : null}
      <div className='flex flex-wrap items-center gap-2 border-t pt-3'>
        {onRemove && !isNew ? (
          <Button
            type='button'
            variant='ghost'
            className='mr-auto text-destructive hover:text-destructive'
            onClick={onRemove}
          >
            {t('quyTrinh7.step.remove')}
          </Button>
        ) : (
          <span className='mr-auto' />
        )}
        <Button type='button' variant='outline' onClick={onClose}>
          {t('quyTrinh7.cancel')}
        </Button>
        <Button
          type='button'
          onClick={() => {
            setTried(true);
            if (Object.keys(problems).length) return;
            onSave(prepared);
            onClose();
          }}
        >
          {t('quyTrinh7.save')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The "+" between steps (v6/06): who usually comes next here, from the flows of the same subsystem, then every role.
 * A role picked adds the step at once; "Cách duyệt khác" adds the head of the submitter's unit and opens it.
 */
export function AddStepPicker({
  typeKey,
  afterRole,
  afterTitle,
  env,
  onPick,
  onOther,
  onClose,
}: {
  readonly typeKey: string;
  /** The role of the step before this place, when it is a role. */
  readonly afterRole: string | null;
  readonly afterTitle: string | null;
  readonly env: Env;
  readonly onPick: (role: string) => void;
  readonly onOther: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const hints = useRoleHints(typeKey, afterRole);
  const folded = foldSearchText(query.trim());
  const known = new Map(env.roles.map((role) => [role.value, role]));
  const suggested: { role: Choice; types: number; of: number }[] = (
    hints.data?.data.roles ?? []
  ).flatMap((hint) => {
    const role = known.get(hint.role);
    return role
      ? [
          {
            role,
            types: hint.types,
            of: hints.data?.data.ofTypes ?? hint.types,
          },
        ]
      : [];
  });
  const rest = useMemo(
    () =>
      env.roles.filter(
        (role) =>
          !suggested.some((item) => item.role.value === role.value) &&
          (!folded || foldSearchText(role.label).includes(folded)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [env.roles, folded, hints.data],
  );
  const row = (role: Choice, note?: string) => (
    <li key={role.value}>
      <button
        type='button'
        className='flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring'
        onClick={() => {
          onPick(role.value);
          onClose();
        }}
      >
        <IconTile
          icon={APPROVER_VISUAL.role.icon}
          tone={APPROVER_VISUAL.role.tone}
          size={24}
        />
        <span className='grid min-w-0 flex-1'>
          <span className='truncate font-medium'>{role.label}</span>
          {note ? (
            <span className='text-xs text-muted-foreground'>{note}</span>
          ) : null}
        </span>
      </button>
    </li>
  );
  return (
    <div className='grid gap-2 text-sm'>
      <p className='flex items-center gap-2 font-semibold'>
        <Plus aria-hidden className='size-4' />
        {afterTitle
          ? t('quyTrinh7.add.after', { step: afterTitle })
          : t('quyTrinh7.add.title')}
      </p>
      <div className='relative'>
        <Search
          aria-hidden
          className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
        />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('quyTrinh7.add.search')}
          aria-label={t('quyTrinh7.add.search')}
          className='pl-8 pointer-coarse:min-h-11'
        />
      </div>
      <ul className='grid max-h-72 gap-0.5 overflow-y-auto'>
        {suggested.length && !folded ? (
          <>
            <li className='px-2 pt-1 text-xs font-semibold text-muted-foreground'>
              {t('quyTrinh7.add.usual')}
            </li>
            {suggested.map((item) =>
              row(
                item.role,
                t('quyTrinh7.add.usage', { count: item.types, of: item.of }),
              ),
            )}
            <li className='px-2 pt-2 text-xs font-semibold text-muted-foreground'>
              {t('quyTrinh7.add.all')}
            </li>
          </>
        ) : null}
        {rest.map((role) => row(role))}
        {rest.length === 0 && (folded || suggested.length === 0) ? (
          <li className='px-2 py-2 text-muted-foreground'>
            {t('quyTrinh7.add.none')}
          </li>
        ) : null}
      </ul>
      <Button
        type='button'
        variant='ghost'
        size='sm'
        className={cn(
          'h-auto min-h-8 justify-self-start py-1 text-left whitespace-normal pointer-coarse:min-h-11',
        )}
        onClick={() => {
          onOther();
          onClose();
        }}
      >
        {t('quyTrinh7.add.other')}
      </Button>
    </div>
  );
}
