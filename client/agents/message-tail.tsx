import {
  chatIsRunning,
  useChatPanel,
  useChatStream,
  useConversation,
  useConversationMessages,
} from '@nocobase/app-plugin-agents/client/chat';
import { useTranslation } from '@nocobase/i18n/client';
import { Loader2 } from 'lucide-react';
import {
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react';

/**
 * The line under the last message of a run that is still going but has said nothing for a while ("Đang làm tiếp", with the
 * seconds since the message last changed). Between two steps the plugin shows nothing but the stop button: the agent is
 * thinking or writing a long file, and nothing on the screen moves. Everything that reports itself is left alone: text being
 * written, a reasoning part, a tool that is still running (its own card counts). It uses only the plugin's public pieces:
 * the `MessageItem` replacement, `useChatPanel`, `useConversation`, `useConversationMessages` and `useChatStream`.
 */

interface Part {
  readonly type: string;
  readonly state?: string;
}
interface MessageLike {
  readonly id: string;
  readonly role: string;
  readonly parts: readonly Part[];
}

/** Whether the last part says by itself that work is going on. */
function reportsItself(parts: readonly Part[]): boolean {
  const last = parts.at(-1);
  if (!last) return false;
  if (last.type === 'text' || last.type === 'reasoning')
    return last.state === 'streaming';
  if (last.type === 'dynamic-tool' || last.type.startsWith('tool-'))
    return !(
      last.state === 'output-available' ||
      last.state === 'output-error' ||
      last.state === 'output-denied'
    );
  return false;
}

function Tail({
  message,
}: {
  readonly message: MessageLike;
}): ReactElement | null {
  const { t } = useTranslation();
  const { conversationId } = useChatPanel();
  const conversation = useConversation(conversationId ?? null, {
    passive: true,
  });
  const messages = useConversationMessages(conversationId ?? null);
  const stream = useChatStream(
    conversation.data?.execution ? (conversationId ?? null) : null,
  );
  const running =
    chatIsRunning(conversation.data ?? null) ||
    stream?.status === 'submitted' ||
    stream?.status === 'streaming';
  const last = messages.items.at(-1)?.id === message.id;
  const lastPart = message.parts.at(-1);
  // What the message looked like when it last changed.
  const signature = `${message.parts.length}:${JSON.stringify(lastPart ?? null).length}`;
  // Seconds since the message last changed: counted by the timer, started again whenever the message changes (set while
  // rendering, as React advises for a value derived from props).
  const [seen, setSeen] = useState(signature);
  const [seconds, setSeconds] = useState(0);
  if (seen !== signature) {
    setSeen(signature);
    setSeconds(0);
  }
  // Before the first visible part the plugin says "Đang suy nghĩ" itself.
  const started = message.parts.some(
    (part) =>
      part.type === 'text' ||
      part.type === 'reasoning' ||
      part.type === 'dynamic-tool' ||
      part.type.startsWith('tool-'),
  );
  const visible = running && last && started && !reportsItself(message.parts);
  useEffect(() => {
    if (!visible) return;
    const tick = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(tick);
  }, [visible, signature]);
  if (!visible) return null;
  return (
    <li
      data-slot='message-tail'
      role='status'
      className='flex items-center gap-2 px-1 text-sm text-muted-foreground'
    >
      <Loader2 aria-hidden='true' className='size-4 shrink-0 animate-spin' />
      <span>{t('luongDuyet.ai.working')}</span>
      {seconds >= 1 ? (
        <span className='tabular-nums'>
          {t('luongDuyet.ai.bash.seconds', { n: seconds })}
        </span>
      ) : null}
    </li>
  );
}

/** `agents.components.replace('MessageItem', ...)`: the plugin's message, and the line under it when it is the last one. */
export function MessageWithTail<
  P extends { readonly message: MessageLike; readonly readOnly?: boolean },
>({
  Default,
  ...props
}: P & { readonly Default: ComponentType<P> }): ReactElement {
  const own = props as unknown as P;
  return (
    <>
      <Default {...own} />
      {own.message.role === 'assistant' && !own.readOnly ? (
        <Tail message={own.message} />
      ) : null}
    </>
  );
}
