import { isGraph, type FlowIssue } from '@erp2/approval-graph';
import { useApiClient } from '@nocobase/app-client';
import {
  useChatPanel,
  useConversationMessages,
  type AIToolRendererProps,
} from '@nocobase/app-plugin-agents/client/chat';
import { useTranslation } from '@nocobase/i18n/client';
import { Loader2, Terminal } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { ProposalCard, type Proposal } from './approval-cards.js';
import { useFlowBridge } from './approval-bridge.js';
import { CommandDetail } from './bash-detail.js';
import {
  descriptionOf,
  errorSummary,
  EXIT,
  inferCommand,
  isProposeOutput,
  parseCommand,
  proposalRefOf,
} from './bash-command.js';
import { Button } from '#components/ui/button';
import { useProcessTypes } from '../pages/settings/process/data.js';

/**
 * The card of the runner agent's `Bash` tool. The runner reports Claude Code's tools as `dynamic-tool` parts named by the
 * tool (`projection.js` of the agents plugin), so `agents.toolRenderers` finds this card by the name `Bash`. The agent only
 * reaches the application through `erp2 approval ...`, so one line says what the command did instead of the plugin's JSON
 * card. No fold, no raw input, no raw output.
 */

/** The page context of the user message that asked for this message: by its link, else the nearest user message before it. */
function userContextBefore(
  items: readonly {
    readonly id: string;
    readonly role: string;
    readonly metadata?: unknown;
  }[],
  messageId: string,
): AIToolRendererProps['context']['sourceContext'] {
  const at = items.findIndex((item) => item.id === messageId);
  const own = items[at]?.metadata as
    { sourceUserMessageId?: string } | undefined;
  const linked = own?.sourceUserMessageId
    ? items.find((item) => item.id === own.sourceUserMessageId)
    : undefined;
  const user =
    linked ??
    (at < 0
      ? undefined
      : items
          .slice(0, at)
          .reverse()
          .find((item) => item.role === 'user'));
  return (
    (
      user?.metadata as
        | { context?: AIToolRendererProps['context']['sourceContext'] }
        | undefined
    )?.context ?? null
  );
}

/** What the detail dialog shows of one command. */
interface Detail {
  readonly command: string;
  readonly output: unknown;
  /** One line of why it failed, '' when it did not. */
  readonly error: string;
  readonly running: boolean;
}

/** Whole seconds since the card was first drawn while `active`, kept after it stops (the time the command took). */
function useElapsed(active: boolean): number {
  const [seconds, setSeconds] = useState(0);
  const since = useRef<number | null>(null);
  useEffect(() => {
    if (!active) return;
    since.current ??= Date.now();
    const tick = setInterval(
      () => setSeconds(Math.floor((Date.now() - (since.current ?? 0)) / 1000)),
      1000,
    );
    return () => clearInterval(tick);
  }, [active]);
  return seconds;
}

/**
 * One line of the card: the sentence, and nothing else but a button that opens the detail (the command and its result) in a
 * dialog. `seconds` is the time the command is taking (live only), `mono` the start of a command nothing is known about.
 */
function Line({
  icon,
  destructive,
  text,
  mono,
  seconds,
  detail,
}: {
  readonly icon: ReactElement;
  readonly destructive?: boolean;
  readonly text: string;
  readonly mono?: string;
  readonly seconds?: number;
  readonly detail: Detail;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type='button'
        data-slot='bash-card'
        aria-label={t('luongDuyet.ai.bash.open', { what: text })}
        onClick={() => setOpen(true)}
        className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 ${destructive ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        {icon}
        <span className='min-w-0 truncate'>{text}</span>
        {mono ? (
          <code className='min-w-0 truncate font-mono text-13 text-muted-foreground'>
            {mono}
          </code>
        ) : null}
        {seconds ? (
          <span className='ml-auto shrink-0 text-13 tabular-nums text-muted-foreground'>
            {t('luongDuyet.ai.bash.seconds', { n: seconds })}
          </span>
        ) : null}
      </button>
      <CommandDetail
        open={open}
        onOpenChange={setOpen}
        title={text}
        command={detail.command}
        output={detail.output}
        error={detail.error}
        running={detail.running}
      />
    </>
  );
}

/** "Đã đọc luồng duyệt <tên loại>": the title of the type when the page already loaded the list, the code otherwise. */
function FlowLine({
  type,
  running,
  icon,
  seconds,
  detail,
}: {
  readonly type: string | undefined;
  readonly running: boolean;
  readonly icon: ReactElement;
  readonly seconds: number;
  readonly detail: Detail;
}): ReactElement {
  const { t } = useTranslation();
  const types = useProcessTypes();
  // A type's title is a translation key, as on the definitions list.
  const key = types.data?.data.find((row) => row.type === type)?.title;
  const title = key ? t(key, { defaultValue: type }) : (type ?? '');
  return (
    <Line
      icon={icon}
      seconds={seconds}
      detail={detail}
      text={t(`luongDuyet.ai.bash.flow${running ? 'Running' : ''}`, {
        type: title,
      })}
    />
  );
}

/** "Xem lệnh" under the proposal card: the same detail dialog, for the command that made it. */
function ViewCommand({ detail }: { readonly detail: Detail }): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button
        type='button'
        variant='ghost'
        size='xs'
        onClick={() => setOpen(true)}
      >
        <Terminal aria-hidden='true' />
        {t('luongDuyet.ai.bash.viewCommand')}
      </Button>
      <CommandDetail
        open={open}
        onOpenChange={setOpen}
        title={t('luongDuyet.ai.bash.propose')}
        command={detail.command}
        output={detail.output}
        error={detail.error}
        running={detail.running}
      />
    </div>
  );
}

/**
 * The card of `erp2 approval propose`: the same card as the application's own agent's proposal (`ProposalCard`), made from the
 * proposal the command stored. The card loads it as the flow page does (`ai/approval/proposals/<id>`), then places it on the
 * open diagram under the same rules. While loading, or when it cannot be loaded (expired, another person's), it is the plain
 * line, and the link in the answer still works.
 */
function ProposeLine({
  id,
  type,
  live,
  token,
  context,
  detail,
  messageId,
  fallback,
}: {
  readonly id: string;
  readonly type: string | undefined;
  readonly live: boolean;
  readonly token: string;
  readonly context: AIToolRendererProps['context'];
  readonly detail: Detail;
  readonly messageId: string;
  readonly fallback: (running: boolean) => ReactElement;
}): ReactElement {
  const api = useApiClient();
  const { page } = useFlowBridge();
  const kind = type ?? page?.type;
  // The snapshot the question was asked with: the plugin links it to the message by `sourceUserMessageId`, which a runner's
  // message may not carry, so then it is read from the user message just before this one (the same turn).
  const { conversationId } = useChatPanel();
  const messages = useConversationMessages(conversationId ?? null);
  const asked = context.sourceContext
    ? context
    : {
        ...context,
        sourceContext: userContextBefore(messages.items, messageId),
      };
  const [loaded, setLoaded] = useState<
    { readonly id: string; readonly proposal: Proposal | null } | undefined
  >();
  useEffect(() => {
    if (!kind) return;
    let current = true;
    api
      .request<{
        data: {
          graph?: unknown;
          issues?: unknown;
          changes?: unknown;
        };
      }>({
        path: `ai/approval/proposals/${encodeURIComponent(id)}?type=${encodeURIComponent(kind)}`,
      })
      .then(
        ({ data }) => {
          if (!current) return;
          setLoaded({
            id,
            proposal: isGraph(data.graph)
              ? {
                  type: kind,
                  graph: data.graph,
                  issues: Array.isArray(data.issues)
                    ? (data.issues as FlowIssue[]).filter(
                        (issue) => issue && typeof issue.level === 'string',
                      )
                    : [],
                  changes: Array.isArray(data.changes)
                    ? data.changes.filter(
                        (line): line is string => typeof line === 'string',
                      )
                    : [],
                }
              : null,
          });
        },
        () => {
          if (current) setLoaded({ id, proposal: null });
        },
      );
    return () => {
      current = false;
    };
  }, [api, id, kind]);
  const ready = loaded?.id === id ? loaded.proposal : null;
  if (ready)
    return (
      <div className='grid gap-1'>
        <ProposalCard
          token={token}
          proposal={ready}
          live={live}
          context={asked}
        />
        <ViewCommand detail={detail} />
      </div>
    );
  return fallback(Boolean(kind) && loaded?.id !== id);
}

export function BashCard({
  part,
  message,
  context,
}: AIToolRendererProps): ReactElement {
  const { t } = useTranslation();
  const state = String((part as { state?: string }).state ?? '');
  const input = (part as { input?: unknown }).input;
  const output = (part as { output?: unknown }).output;
  const errorText = (part as { errorText?: unknown }).errorText;
  const command =
    input && typeof input === 'object'
      ? (input as { command?: unknown }).command
      : undefined;
  const parsed = parseCommand(command);
  /** The state this card was first drawn in: a command already finished then is history, and history places nothing. */
  const [first] = useState(state);
  const running = state !== 'output-available';
  const seconds = useElapsed(first !== 'output-available' && running);

  const failed =
    state === 'output-error' ||
    (typeof output === 'string' && EXIT.test(output.trim()));
  const reason = failed
    ? errorSummary(
        typeof errorText === 'string' && errorText ? errorText : output,
      )
    : '';
  const detail: Detail = {
    command: typeof command === 'string' ? command : '',
    output,
    error: failed
      ? reason
        ? t('luongDuyet.ai.bash.failedWith', { reason })
        : t('luongDuyet.ai.bash.failed')
      : '',
    running: !failed && running,
  };
  // The seconds it took stay on a command seen running; history has none.
  const shown = seconds >= 1 ? seconds : undefined;
  if (failed)
    return (
      <Line
        destructive
        icon={<Terminal className='size-4 shrink-0' />}
        text={detail.error}
        seconds={shown}
        detail={detail}
      />
    );

  const icon = running ? (
    <Loader2 className='size-4 shrink-0 animate-spin' />
  ) : (
    <Terminal className='size-4 shrink-0' />
  );
  const proposal =
    (parsed.kind === 'propose' || isProposeOutput(output)) && !running
      ? proposalRefOf(output)
      : null;
  if (proposal)
    return (
      <ProposeLine
        id={proposal.id}
        type={proposal.type}
        live={first !== 'output-available' && !context.readOnly}
        token={`${message.id}:${(part as { toolCallId?: string }).toolCallId ?? ''}`}
        context={context}
        detail={detail}
        messageId={message.id}
        fallback={(loading) => (
          <Line
            icon={
              loading ? (
                <Loader2 className='size-4 shrink-0 animate-spin' />
              ) : (
                icon
              )
            }
            text={t(`luongDuyet.ai.bash.propose${loading ? 'Running' : ''}`)}
            detail={detail}
          />
        )}
      />
    );
  if (parsed.kind === 'flow')
    return (
      <FlowLine
        type={parsed.first}
        running={running}
        icon={icon}
        seconds={shown ?? 0}
        detail={detail}
      />
    );
  if (parsed.kind !== 'other')
    return (
      <Line
        icon={icon}
        seconds={shown}
        detail={detail}
        text={t(
          `luongDuyet.ai.bash.${parsed.kind}${running ? 'Running' : ''}`,
          {
            number: parsed.second ?? '',
          },
        )}
      />
    );
  // Not an `erp2 approval` command: the agent's own sentence (`description`), else what the command's text says it does.
  const said = descriptionOf(input);
  if (said)
    return <Line icon={icon} seconds={shown} detail={detail} text={said} />;
  const guess = inferCommand(command);
  return (
    <Line
      icon={icon}
      seconds={shown}
      detail={detail}
      text={t(`luongDuyet.ai.bash.${guess.kind}${running ? 'Running' : ''}`, {
        file: guess.file ?? '',
      })}
      {...(guess.kind === 'run' && guess.head ? { mono: guess.head } : {})}
    />
  );
}
