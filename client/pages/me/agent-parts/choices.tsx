import { useAgentText } from '@nocobase/app-plugin-agents/client/chat';
import { useTranslation } from '@nocobase/i18n/client';
import { Bot, ChartColumn, Laptop, Warehouse } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { TONE_CLASSES } from '#components/tone';

import type { ChatAgentRow } from './model.js';

const LOOK = [
  { icon: Bot, tone: 'violet' },
  { icon: ChartColumn, tone: 'orange' },
  { icon: Warehouse, tone: 'teal' },
  { icon: Laptop, tone: 'blue' },
] as const;

/** "Agent trả lời bạn": one card each, the chosen one framed. */
export function AgentChoices({
  agents,
  chosen,
  busy,
  onChoose,
}: {
  readonly agents: readonly ChatAgentRow[];
  readonly chosen: string | null;
  readonly busy: boolean;
  readonly onChoose: (agent: ChatAgentRow) => void;
}): ReactElement {
  const { t } = useTranslation();
  const text = useAgentText();
  return (
    <div
      role='radiogroup'
      aria-label={t('personal.me.agent.answers')}
      className='flex flex-col gap-2.5'
    >
      {agents.map((agent, index) => {
        const { icon: Icon, tone } = LOOK[index % LOOK.length];
        const active = agent.id === chosen;
        const sub = [
          agent.isSystemDefault ? t('personal.me.agent.preset') : null,
          text.description(agent),
        ]
          .filter(Boolean)
          .join(', ');
        return (
          <button
            key={agent.id}
            type='button'
            role='radio'
            aria-checked={active}
            disabled={busy}
            data-testid='me-agent'
            onClick={() => onChoose(agent)}
            className={cn(
              'bg-card flex min-h-[70px] items-center gap-3 rounded-[14px] border px-4 py-3 text-left',
              active
                ? 'border-primary ring-primary ring-1'
                : 'hover:bg-muted/40',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-[10px]',
                TONE_CLASSES[tone].soft,
              )}
            >
              <Icon className='size-[18px]' />
            </span>
            <span className='flex min-w-0 flex-1 flex-col'>
              <b className='text-[15.5px] leading-tight font-semibold break-words @[640px]:text-14'>
                {text.name(agent)}
              </b>
              {sub ? (
                <small className='text-muted-foreground text-[13.5px] leading-[1.4] @[640px]:text-[12.5px]'>
                  {sub}
                </small>
              ) : null}
              {agent.availability.online ? null : (
                <small className='text-tone-orange text-13'>
                  {t('personal.me.agent.notReady')}
                </small>
              )}
            </span>
            <span
              aria-hidden
              className={cn(
                'size-[20px] shrink-0 rounded-full border-2',
                active ? 'border-primary border-[6px]' : 'border-input',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}
