import { useApiClient } from '@nocobase/app-client';
import {
  useChatPanel,
  useSetting,
} from '@nocobase/app-plugin-agents/client/chat';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '#components/ui/button';

/**
 * The "Bắt đầu" band of System settings › AI (docs/design/lam-lai-ai.md, mục 2.2): four steps with a true/false answer
 * each, drawn under the tab strip while one is not done and gone when all are. The first three come from
 * `GET /api/aiAssistant/setup` (three flags, no names); the fourth is whether this person has a conversation. Shown only
 * to who manages agents, since each button leads to a page they alone may use.
 */
interface Flags {
  readonly connected: boolean;
  readonly agentReady: boolean;
  readonly assistantGranted: boolean;
  readonly tried: boolean;
}

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'ready'; readonly flags: Flags };

const STEPS = ['connect', 'agent', 'grant', 'try'] as const;
type Step = (typeof STEPS)[number];

export function AiSetupBand({ page }: { page: string }): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const manages = useSetting('agents.agents', 'manage');
  const panel = useChatPanel();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!manages) return;
    let active = true;
    void Promise.all([
      api.request<{
        data: Omit<Flags, 'tried'>;
      }>({ path: 'aiAssistant/setup' }),
      api
        .request<{ data: unknown[] }>({
          path: 'agents/conversations',
          query: { pageSize: 1 },
        })
        .then(({ data }) => Array.isArray(data) && data.length > 0)
        .catch(() => false),
    ])
      .then(([setup, tried]) => {
        if (active)
          setState({ kind: 'ready', flags: { ...setup.data, tried } });
      })
      // Refetches after another tab was used, so a step done there ticks without a reload.
      .catch(() => {
        if (active) setState({ kind: 'error' });
      });
    return () => {
      active = false;
    };
  }, [api, manages, page, attempt]);

  const go = useCallback(
    (step: Step) => {
      if (step === 'connect') void navigate('/settings/runtimes/connect');
      else if (step === 'agent') void navigate('/settings/agents');
      else if (step === 'grant') void navigate('/settings/permissions');
      else panel.openChat();
    },
    [navigate, panel],
  );

  if (!manages || state.kind === 'loading') return null;
  if (state.kind === 'error')
    return (
      <div
        data-slot='ai-setup-band'
        className='mx-4 mt-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm sm:mx-6 md:mx-8'
      >
        <span className='text-muted-foreground'>
          {t('pageTabs.ai.setup.error')}
        </span>
        <Button
          variant='outline'
          size='sm'
          onClick={() => {
            setState({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        >
          {t('pageTabs.ai.setup.retry')}
        </Button>
      </div>
    );
  const { flags } = state;
  const done: Record<Step, boolean> = {
    connect: flags.connected,
    agent: flags.agentReady,
    grant: flags.assistantGranted,
    try: flags.tried,
  };
  if (STEPS.every((step) => done[step])) return null;
  const tone = (ok: boolean) =>
    ok
      ? 'text-sm font-semibold text-(--status-success)'
      : 'text-sm font-semibold text-(--status-warning)';
  const label = (ok: boolean) =>
    ok ? t('pageTabs.ai.setup.done') : t('pageTabs.ai.setup.pending');
  return (
    <section
      data-slot='ai-setup-band'
      aria-label={t('pageTabs.ai.setup.title')}
      className='mx-4 mt-3 rounded-lg border bg-card sm:mx-6 md:mx-8'
    >
      <h2 className='px-3 pt-2.5 pb-1 text-sm font-semibold'>
        {t('pageTabs.ai.setup.title')}
      </h2>
      <ol>
        {STEPS.map((step, index) => (
          <li
            key={step}
            data-step={step}
            data-done={done[step] ? 'true' : 'false'}
            className='grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 border-t px-3 py-2 sm:grid-cols-[1.5rem_minmax(0,1fr)_3.5rem_9rem]'
          >
            <span className='grid size-6 place-items-center rounded-md bg-muted text-xs'>
              {index + 1}
            </span>
            <div className='min-w-0'>
              <div className='text-sm font-medium'>
                {t(`pageTabs.ai.setup.${step}.title`)}
                <span className={`${tone(done[step])} ml-2 sm:hidden`}>
                  {label(done[step])}
                </span>
              </div>
              <div className='text-xs text-muted-foreground'>
                {t(`pageTabs.ai.setup.${step}.description`)}
              </div>
            </div>
            <span className={`${tone(done[step])} hidden sm:block`}>
              {label(done[step])}
            </span>
            {step === 'agent' && page === 'agents' ? (
              <span />
            ) : (
              <Button
                variant='outline'
                size='sm'
                className='justify-self-end'
                onClick={() => go(step)}
              >
                {t(`pageTabs.ai.setup.${step}.action`)}
              </Button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
