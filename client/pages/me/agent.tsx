import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import {
  agentsQueryClient,
  chatKeys,
  useChatAgents,
  useSetting,
} from '@nocobase/app-plugin-agents/client/chat';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Bot } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { Loading } from '#components/loading';
import { Button } from '#components/ui/button';

import { AskBanner } from './agent-parts/banner.js';
import { AgentChoices } from './agent-parts/choices.js';
import { EffortCard } from './agent-parts/effort.js';
import { MyMachines } from './agent-parts/machines.js';
import type { AgentUsage, Preferences } from './agent-parts/model.js';
import { UsageCard } from './agent-parts/usage.js';
import { useFigure } from './use-figure.js';

/**
 * Personal settings › Agent (mock `storage/ui-workflow/qt-bo-o/mau-ca-nhan/cn-4`, approved 25/12/2026): sample
 * questions that open the chat, which agent answers, how hard it thinks, and what the person's own runs used in 30
 * days. Changes apply at once. It reads and saves `/api/agents/chatPreferences`.
 */
export default function AgentPreferencesPage(): ReactElement {
  const { t } = useTranslation();
  const { session } = useAuthentication();
  const api = useApiClient();
  const toaster = useToaster();
  const mayChat = useCan({
    resource: { type: 'settings', id: 'erp.assistant' },
    action: 'use',
  }).can;
  const manages = useSetting('agents.agents', 'manage');
  const agents = useChatAgents();
  const usage = useFigure<AgentUsage>('me/agentUsage');
  const [preferences, setPreferences] = useState<Preferences | null>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.request<{ data: Preferences }>({ path: 'agents/chatPreferences' }).then(
      (reply) => {
        if (active) setPreferences(reply.data);
      },
      () => {
        if (active) setPreferences(null);
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  const save = (patch: Partial<Preferences>): void => {
    setSaving(true);
    api
      .request<{ data: Preferences }>({
        path: 'agents/chatPreferences',
        method: 'PATCH',
        json: patch,
      })
      .then(
        (reply) => {
          setPreferences(reply.data);
          // The panel reads the same two answers.
          const cache = agentsQueryClient();
          void cache.invalidateQueries({ queryKey: chatKeys.preferences });
          void cache.invalidateQueries({ queryKey: chatKeys.agents });
        },
        () =>
          toaster.show({ type: 'error', title: t('personal.agent.failed') }),
      )
      .finally(() => setSaving(false));
  };

  const title = <h1 className='sr-only'>{t('personal.agent.title')}</h1>;
  if (agents.isPending || preferences === undefined) return <Loading />;
  if (agents.isError || preferences === null)
    return (
      <p className='text-14 text-muted-foreground p-6'>
        {t('personal.me.agent.loadFailed')}
      </p>
    );
  if (!agents.data.length)
    return (
      <div className='flex flex-col items-start gap-3 p-6'>
        {title}
        <p className='text-14'>{t('personal.me.agent.none')}</p>
        {manages ? (
          <Button nativeButton={false} render={<Link to='/settings/agents' />}>
            <Bot aria-hidden />
            {t('personal.me.agent.setUp')}
          </Button>
        ) : null}
      </div>
    );

  const system = agents.data.find((agent) => agent.isSystemDefault);
  const chosen =
    agents.data.find((agent) => agent.id === preferences.defaultAgentId) ??
    system;
  const used = usage.data && usage.data.totalRuns > 0 ? usage.data : null;
  return (
    <div className='@container flex w-full flex-col gap-[18px] p-3.5 @[640px]:px-[29px] @[640px]:py-[22px]'>
      {title}
      {mayChat || manages ? <AskBanner agentId={chosen?.id ?? null} /> : null}
      <div className='grid items-start gap-[18px] @[900px]:grid-cols-2 @[900px]:gap-x-6'>
        <Section title={t('personal.me.agent.answers')}>
          <AgentChoices
            agents={agents.data}
            chosen={chosen?.id ?? null}
            busy={saving}
            onChoose={(agent) => {
              if (agent.id !== chosen?.id)
                save({
                  defaultAgentId: agent.isSystemDefault ? null : agent.id,
                });
            }}
          />
          {session ? <MyMachines userId={session.user.id} /> : null}
        </Section>
        <div className='flex min-w-0 flex-col gap-[18px]'>
          <Section title={t('personal.me.agent.thinking')}>
            <EffortCard
              value={preferences.effort}
              busy={saving}
              onChange={(effort) => save({ effort })}
            />
          </Section>
          {used ? (
            <Section title={t('personal.me.agent.last30')}>
              <UsageCard usage={used} />
            </Section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-label={title} className='min-w-0'>
      <h2 className='text-16 mb-2 font-semibold tracking-tight @[640px]:text-[14.5px]'>
        {title}
      </h2>
      {children}
    </section>
  );
}
