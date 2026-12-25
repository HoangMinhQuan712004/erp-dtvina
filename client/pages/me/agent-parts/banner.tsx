import { useToaster } from '@nocobase/app-client';
import {
  useChatController,
  useChatPanel,
} from '@nocobase/app-plugin-agents/client/chat';
import { useTranslation } from '@nocobase/i18n/client';
import { Send, Settings } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { useFeatureOff } from '#lib/features';

const KEY = 'erp2:me-agent';

/** The samples: pressing one sends it as a new conversation and opens the panel on it. */
export function AskBanner({
  agentId,
}: {
  readonly agentId: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const noSales = useFeatureOff('sales');
  const noStock = useFeatureOff('stock');
  const ask = useAsk(agentId);
  const samples = [
    'approval',
    ...(noSales ? [] : ['sales']),
    ...(noStock ? [] : ['stock']),
  ];
  return (
    <section className='from-tone-teal-surface to-tone-blue-surface flex items-center gap-4 overflow-hidden rounded-[14px] border bg-linear-to-r px-4 py-4 @[640px]:min-h-[140px] @[640px]:px-6'>
      <div className='min-w-0 flex-1'>
        <p className='text-[20px] leading-tight font-bold tracking-tight @[640px]:text-[22px]'>
          {t('personal.me.agent.bannerTitle')}
        </p>
        <p className='text-muted-foreground mt-1 text-[15px] @[640px]:text-14'>
          {t('personal.me.agent.bannerText')}
        </p>
        <div className='mt-3 flex flex-col gap-2 @[640px]:flex-row @[640px]:flex-wrap'>
          {samples.map((key) => {
            const text = t(`personal.me.agent.samples.${key}`);
            return (
              <button
                key={key}
                type='button'
                disabled={ask.busy}
                onClick={() => ask.send(text)}
                className='bg-card hover:bg-muted/50 text-14 flex min-h-[36px] items-center justify-between gap-2.5 rounded-[9px] border px-3.5 py-1.5 text-left font-semibold disabled:opacity-60 pointer-coarse:min-h-11'
              >
                {text}
                <Send aria-hidden className='text-primary size-4 shrink-0' />
              </button>
            );
          })}
        </div>
      </div>
      <Drawing />
    </section>
  );
}

function useAsk(agentId: string | null): {
  readonly busy: boolean;
  readonly send: (text: string) => void;
} {
  const { t } = useTranslation();
  const toaster = useToaster();
  const controller = useChatController();
  const { openChat } = useChatPanel();
  const [busy, setBusy] = useState(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const send = (text: string): void => {
    stop.current?.();
    let clientId: string | undefined;
    const done = (): void => {
      offUpdated();
      offState();
      setBusy(false);
    };
    const failed = (): void => {
      done();
      openChat({ conversationId: null, agentId, draft: text });
      toaster.show({ type: 'error', title: t('personal.me.agent.askFailed') });
    };
    const offUpdated = controller.submissions.onUpdated((detail, record) => {
      if (record.clientId !== clientId) return;
      done();
      openChat({ conversationId: detail.id });
    });
    const offState = controller.submissions.subscribe(() => {
      const record = controller.submissions
        .snapshot()
        .find((item) => item.clientId === clientId);
      if (
        record &&
        ['rejected', 'notSubmitted', 'creationUnknown'].includes(record.status)
      )
        failed();
    });
    stop.current = () => {
      offUpdated();
      offState();
    };
    setBusy(true);
    const sent = controller.submissions.submit({
      content: text,
      context: undefined,
      attachments: [],
      conversationId: null,
      editorKey: KEY,
      create: { ...(agentId ? { agentId } : {}), source: 'askAgent' },
    });
    if (!sent) failed();
    else clientId = controller.submissions.snapshot().at(-1)?.clientId;
  };
  return { busy, send };
}

/** A small drawing: the assistant, what it answers, and the work behind it. */
function Drawing(): ReactElement {
  return (
    <svg
      aria-hidden
      viewBox='0 0 240 130'
      className='text-primary/60 mr-6 hidden h-[118px] w-[218px] shrink-0 @[860px]:block'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
    >
      <circle cx='62' cy='12' r='6' />
      <path d='M62 18v12' />
      <rect
        x='14'
        y='30'
        width='96'
        height='74'
        rx='14'
        className='fill-card'
      />
      <rect x='27' y='46' width='70' height='34' rx='10' />
      <circle cx='47' cy='63' r='5' />
      <circle cx='77' cy='63' r='5' />
      <path d='M50 92h24M4 58v20M120 58v20M32 104v18h60v-18' />
      <path
        d='M128 10h80a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6h-56l-14 12v-12h-10a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6Z'
        className='fill-card'
      />
      <path d='M140 24h50M140 36h34' />
      <Settings x='170' y='64' width='56' height='56' strokeWidth='1' />
    </svg>
  );
}
