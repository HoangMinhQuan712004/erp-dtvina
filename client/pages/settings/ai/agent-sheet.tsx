import { useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import type {
  AgentActionOption,
  AgentChange,
  AgentView,
} from '@nocobase/app-plugin-agents/shared/agents';
import type { Run } from '@nocobase/app-plugin-agents/shared/runs';
import { GLOBAL_SKILL_TARGET } from '@nocobase/app-plugin-agents/shared/skills';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';
import { Textarea } from '#components/ui/textarea';
import { Skeleton } from '#components/ui/skeleton';

import { ConfirmAction } from '../shared.js';
import { AiSheet, AiSheetFrame } from './ai-sheet.js';
import { agoText } from '../technical/format.js';
import { LoadError } from './bits.js';
import { statusOf, useLoad } from './use-load.js';

const DEFAULT_EFFORT = '__default__';

const RUN_COLOUR = {
  queued: 'draft',
  dispatched: 'approved',
  running: 'active',
  completed: 'completed',
  failed: 'cancelled',
  cancelled: 'closed',
} as const;

/** The agent's drawer (docs/design/lam-lai-ai-2.md, mục 5): its settings, what it may do, its runs, its history. */
export function AgentSheet({
  agent,
  roles,
  onClose,
  onSaved,
}: {
  readonly agent: AgentView | undefined;
  readonly roles: readonly { readonly key: string; readonly title: string }[];
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement {
  return (
    <AiSheet
      open={agent !== undefined}
      onClose={onClose}
      testId='ai-agent-sheet'
    >
      {agent ? (
        <AgentBody
          key={agent.id}
          agent={agent}
          roles={roles}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </AiSheet>
  );
}

function AgentBody({
  agent,
  roles,
  onClose,
  onSaved,
}: {
  readonly agent: AgentView;
  readonly roles: readonly { readonly key: string; readonly title: string }[];
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const [goodAt, setGoodAt] = useState(agent.description ?? '');
  const [effort, setEffort] = useState(agent.effort ?? DEFAULT_EFFORT);
  const [enabled, setEnabled] = useState(agent.status === 'enabled');
  const [audience, setAudience] = useState<'everyone' | 'roles'>(
    agent.chatRoles?.length ? 'roles' : 'everyone',
  );
  const [chosen, setChosen] = useState<readonly string[]>(
    agent.chatRoles ?? [],
  );
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [stale, setStale] = useState(false);

  const dirty =
    goodAt !== (agent.description ?? '') ||
    effort !== (agent.effort ?? DEFAULT_EFFORT) ||
    enabled !== (agent.status === 'enabled') ||
    audience !== (agent.chatRoles?.length ? 'roles' : 'everyone') ||
    chosen.join(',') !== (agent.chatRoles ?? []).join(',');
  const missingGoodAt = enabled && goodAt.trim() === '';
  const missingRoles = audience === 'roles' && chosen.length === 0;
  const close = () => (dirty ? setAsking(true) : onClose());

  const save = async () => {
    setSubmitted(true);
    if (missingGoodAt || missingRoles) return;
    setBusy(true);
    try {
      await api.updateAgent(agent.id, {
        description: goodAt.trim() || null,
        effort: effort === DEFAULT_EFFORT ? null : effort,
        enabled,
        chatRoles: audience === 'roles' ? [...chosen] : null,
        expectedRevision: agent.revision,
      });
      toaster.show({
        type: 'success',
        title: t('aiDesk.agents.saved', { name: agent.name }),
      });
      onSaved();
      onClose();
    } catch (error) {
      if (statusOf(error) === 409) setStale(true);
      else
        toaster.show({ type: 'error', title: t('aiDesk.agents.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AiSheetFrame
      title={agent.name}
      onClose={close}
      footer={
        <>
          <Button variant='outline' onClick={close}>
            {t('aiDesk.cancel')}
          </Button>
          {agent.canEdit ? (
            <PendingButton
              type='submit'
              form='ai-agent-form'
              busy={busy}
              disabled={!dirty}
            >
              {t('aiDesk.save')}
            </PendingButton>
          ) : null}
        </>
      }
    >
      <Tabs
        defaultValue='settings'
        className='flex min-h-0 flex-1 flex-col gap-0'
      >
        <div className='shrink-0 overflow-x-auto border-b px-4'>
          <TabsList variant='line' className='w-max'>
            {(['settings', 'actions', 'runs', 'history'] as const).map(
              (value) => (
                <TabsTrigger key={value} value={value}>
                  {t(`aiDesk.agents.tabs.${value}`)}
                </TabsTrigger>
              ),
            )}
          </TabsList>
        </div>
        <TabsContent
          value='settings'
          className='min-h-0 flex-1 overflow-y-auto p-4'
        >
          <form
            id='ai-agent-form'
            className='flex flex-col gap-5'
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='ai-agent-good-at'>
                {t('aiDesk.agents.goodAt')}
              </Label>
              <Textarea
                id='ai-agent-good-at'
                rows={3}
                value={goodAt}
                disabled={!agent.canEdit}
                aria-invalid={submitted && missingGoodAt}
                onChange={(event) => setGoodAt(event.target.value)}
              />
              {submitted && missingGoodAt ? (
                <p className='text-sm text-destructive'>
                  {t('aiDesk.agents.goodAtRequired')}
                </p>
              ) : null}
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='ai-agent-effort'>
                {t('aiDesk.agents.effort')}
              </Label>
              <Select
                items={[
                  {
                    value: DEFAULT_EFFORT,
                    label: t('aiDesk.agents.effortDefault'),
                  },
                  ...agent.efforts.map((value) => ({
                    value,
                    label: t(`aiDesk.agents.effortLevel.${value}`, {
                      defaultValue: value,
                    }),
                  })),
                ]}
                value={effort}
                disabled={!agent.canEdit}
                onValueChange={(next) => next && setEffort(String(next))}
              >
                <SelectTrigger id='ai-agent-effort' className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_EFFORT}>
                    {t('aiDesk.agents.effortDefault')}
                  </SelectItem>
                  {agent.efforts.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`aiDesk.agents.effortLevel.${value}`, {
                        defaultValue: value,
                      })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <fieldset className='flex flex-col gap-2' disabled={!agent.canEdit}>
              <legend className='mb-1 text-sm font-medium'>
                {t('aiDesk.agents.audience')}
              </legend>
              <RadioGroup
                value={audience}
                onValueChange={(next) =>
                  setAudience(next === 'roles' ? 'roles' : 'everyone')
                }
              >
                <Label className='font-normal'>
                  <RadioGroupItem value='everyone' />
                  {t('aiDesk.agents.everyone')}
                </Label>
                <Label className='font-normal'>
                  <RadioGroupItem value='roles' />
                  {t('aiDesk.agents.someRoles')}
                </Label>
              </RadioGroup>
              {audience === 'roles' ? (
                <div className='ml-6 flex flex-col gap-2 rounded-lg border p-3'>
                  {roles.map((role) => (
                    <Label key={role.key} className='font-normal'>
                      <Checkbox
                        checked={chosen.includes(role.key)}
                        onCheckedChange={(on) =>
                          setChosen((current) =>
                            on
                              ? [...current, role.key]
                              : current.filter((key) => key !== role.key),
                          )
                        }
                      />
                      {role.title}
                    </Label>
                  ))}
                  {submitted && missingRoles ? (
                    <p className='text-sm text-destructive'>
                      {t('aiDesk.agents.rolesRequired')}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <Link
                to='/settings/permissions'
                className='text-sm text-primary underline-offset-4 hover:underline'
              >
                {t('aiDesk.agents.grantLink')}
              </Link>
            </fieldset>
            <Label className='justify-between font-medium'>
              {t('aiDesk.agents.enabled')}
              <Switch
                checked={enabled}
                disabled={!agent.canEdit}
                onCheckedChange={setEnabled}
                aria-label={t('aiDesk.agents.enabled')}
              />
            </Label>
            {stale ? (
              <p role='alert' className='text-sm text-destructive'>
                {t('aiDesk.agents.stale')}{' '}
                <button
                  type='button'
                  className='underline'
                  onClick={() => {
                    onSaved();
                    onClose();
                  }}
                >
                  {t('aiDesk.reload')}
                </button>
              </p>
            ) : null}
          </form>
        </TabsContent>
        <TabsContent
          value='actions'
          className='min-h-0 flex-1 overflow-y-auto p-4'
        >
          <ActionsTab agent={agent} />
        </TabsContent>
        <TabsContent
          value='runs'
          className='min-h-0 flex-1 overflow-y-auto p-4'
        >
          <RunsTab agentId={agent.id} />
        </TabsContent>
        <TabsContent
          value='history'
          className='min-h-0 flex-1 overflow-y-auto p-4'
        >
          <HistoryTab agentId={agent.id} />
        </TabsContent>
      </Tabs>
      <ConfirmAction
        open={asking}
        title={t('aiDesk.discard.title')}
        description={t('aiDesk.discard.description')}
        confirmLabel={t('aiDesk.discard.confirm')}
        cancelLabel={t('aiDesk.discard.keep')}
        busy={false}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          onClose();
        }}
      />
    </AiSheetFrame>
  );
}

function useText(): (
  value: { readonly key: string; readonly ns?: string } | undefined,
  fallback: string,
) => string {
  const { t } = useTranslation();
  return (value, fallback) =>
    value
      ? value.ns
        ? t(value.key, { ns: value.ns, defaultValue: fallback })
        : value.key
      : fallback;
}

function ActionsTab({ agent }: { readonly agent: AgentView }): ReactElement {
  const { t } = useTranslation();
  const api = useAgentsApi();
  const text = useText();
  const options = useLoad<AgentActionOption[]>('ai:actions', () =>
    api.agentActions(),
  );
  const attached = useLoad<string[]>('ai:skills:global', () =>
    api.scopeSkills(GLOBAL_SKILL_TARGET.scope, GLOBAL_SKILL_TARGET.scopeId),
  );
  const skills = useLoad('ai:skills', () => api.skills());
  const people = useLoad('ai:users', () => api.users());
  const [userId, setUserId] = useState<string | null>(null);
  const reach = useLoad(
    `ai:reach:${agent.id}:${userId ?? ''}`,
    () => api.agentReach(agent.id, userId ?? ''),
    userId !== null,
  );
  const held = useMemo(() => new Set(agent.actions), [agent.actions]);
  const groups = useMemo(() => {
    const map = new Map<
      string,
      { title: string; items: AgentActionOption[] }
    >();
    for (const option of options.data ?? []) {
      if (!held.has(option.key)) continue;
      const group = map.get(option.group) ?? {
        title: text(option.groupTitle, option.group),
        items: [],
      };
      group.items.push(option);
      map.set(option.group, group);
    }
    return [...map.values()];
  }, [options.data, held, text]);
  if (options.error)
    return <LoadError error={options.error} retry={options.reload} />;
  if (!options.data) return <Skeleton className='h-24' />;
  const mine = new Set(reach.data?.actions ?? []);
  const attachedSkills = (skills.data ?? []).filter((skill) =>
    (attached.data ?? []).includes(skill.id),
  );
  return (
    <div className='flex flex-col gap-6 text-sm' data-testid='ai-agent-actions'>
      <section className='flex flex-col gap-2'>
        <h3 className='font-medium'>{t('aiDesk.agents.actionsTitle')}</h3>
        {groups.length === 0 ? (
          <p className='text-muted-foreground'>
            {t('aiDesk.agents.actionsNone')}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.title}>
              <p className='font-medium'>{group.title}</p>
              <ul className='ml-4 list-disc text-muted-foreground'>
                {group.items.map((option) => (
                  <li key={option.key}>
                    {text(option.title, option.key)}
                    {userId && reach.data && !mine.has(option.key)
                      ? ` ${t('aiDesk.agents.reachNo')}`
                      : ''}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
        {groups.length > 0 ? (
          <div className='flex flex-col gap-1.5'>
            <Label>{t('aiDesk.agents.reachPick')}</Label>
            <Select
              items={(people.data ?? []).map((person) => ({
                value: person.id,
                label: person.name,
              }))}
              value={userId}
              onValueChange={(next) => setUserId(next ? String(next) : null)}
            >
              <SelectTrigger className='w-full'>
                <SelectValue
                  placeholder={t('aiDesk.agents.reachPlaceholder')}
                />
              </SelectTrigger>
              <SelectContent>
                {(people.data ?? []).map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </section>
      <section className='flex flex-col gap-2'>
        <h3 className='font-medium'>{t('aiDesk.agents.skillsTitle')}</h3>
        {attachedSkills.length === 0 ? (
          <p className='text-muted-foreground'>
            {t('aiDesk.agents.skillsNone')}
          </p>
        ) : (
          <ul className='ml-4 list-disc'>
            {attachedSkills.map((skill) => (
              <li key={skill.id}>{skill.name}</li>
            ))}
          </ul>
        )}
        <Link
          to='/settings/skills'
          className='text-primary underline-offset-4 hover:underline'
        >
          {t('aiDesk.agents.skillsLink')}
        </Link>
      </section>
    </div>
  );
}

function RunsTab({ agentId }: { readonly agentId: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const runs = useLoad<Run[]>(`ai:runs:${agentId}`, () =>
    api.runs({ agentId, pageSize: 20 }),
  );
  if (runs.error) return <LoadError error={runs.error} retry={runs.reload} />;
  if (!runs.data) return <Skeleton className='h-24' />;
  if (runs.data.length === 0)
    return (
      <p className='text-sm text-muted-foreground'>
        {t('aiDesk.agents.runsNone')}
      </p>
    );
  return (
    <ul className='flex flex-col divide-y rounded-lg border text-sm'>
      {runs.data.map((run) => (
        <li key={run.id} className='flex items-center gap-3 px-3 py-2'>
          <StatusBadge
            status={RUN_COLOUR[run.status] ?? 'draft'}
            dot={false}
            className='rounded-md'
          >
            {t(`aiDesk.runStatus.${run.status}`, { defaultValue: run.status })}
          </StatusBadge>
          <span className='min-w-0 flex-1 truncate text-muted-foreground'>
            {run.runnerName ?? ''}
          </span>
          <span className='shrink-0 text-muted-foreground'>
            {agoText((run as { createdAt?: string }).createdAt, i18n.language)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function HistoryTab({ agentId }: { readonly agentId: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const history = useLoad<AgentChange[]>(`ai:history:${agentId}`, () =>
    api.agentHistory(agentId),
  );
  if (history.error)
    return <LoadError error={history.error} retry={history.reload} />;
  if (!history.data) return <Skeleton className='h-24' />;
  if (history.data.length === 0)
    return (
      <p className='text-sm text-muted-foreground'>
        {t('aiDesk.agents.historyNone')}
      </p>
    );
  return (
    <ul className='flex flex-col divide-y rounded-lg border text-sm'>
      {history.data.map((change) => (
        <li key={change.id} className='flex flex-col gap-0.5 px-3 py-2'>
          <span className='font-medium'>
            {t(`aiDesk.agents.change.${change.action}`, {
              defaultValue: change.action,
            })}
          </span>
          <span className='text-muted-foreground'>
            {change.actorName ?? t('aiDesk.agents.changeSystem')}
            {', '}
            {agoText(change.createdAt, i18n.language)}
          </span>
        </li>
      ))}
    </ul>
  );
}
