import type { AIToolRendererProps } from '@nocobase/app-plugin-agents/client/chat';
import { useTranslation } from '@nocobase/i18n/client';
import { Loader2, Terminal } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { errorSummary, EXIT, parseCommand } from './bash-command.js';
import { useProcessTypes } from '../pages/settings/process/data.js';

/**
 * The card of the runner agent's `Bash` tool. The runner reports Claude Code's tools as `dynamic-tool` parts named by the
 * tool (`projection.js` of the agents plugin), so `agents.toolRenderers` finds this card by the name `Bash`. The agent only
 * reaches the application through `erp2 approval ...`, so one line says what the command did instead of the plugin's JSON
 * card. No fold, no raw input, no raw output.
 */

function Line({
  icon,
  destructive,
  children,
}: {
  readonly icon: ReactElement;
  readonly destructive?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot='bash-card'
      className={`flex items-center gap-2 py-1 text-sm ${destructive ? 'text-destructive' : 'text-muted-foreground'}`}
    >
      {icon}
      <span className='min-w-0 truncate'>{children}</span>
    </div>
  );
}

/** "Đã đọc luồng duyệt <tên loại>": the title of the type when the page already loaded the list, the code otherwise. */
function FlowLine({
  type,
  running,
  icon,
}: {
  readonly type: string | undefined;
  readonly running: boolean;
  readonly icon: ReactElement;
}): ReactElement {
  const { t } = useTranslation();
  const types = useProcessTypes();
  // A type's title is a translation key, as on the definitions list.
  const key = types.data?.data.find((row) => row.type === type)?.title;
  const title = key ? t(key, { defaultValue: type }) : (type ?? '');
  return (
    <Line icon={icon}>
      {t(`luongDuyet.ai.bash.flow${running ? 'Running' : ''}`, { type: title })}
    </Line>
  );
}

export function BashCard({ part }: AIToolRendererProps): ReactElement {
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

  const failed =
    state === 'output-error' ||
    (typeof output === 'string' && EXIT.test(output.trim()));
  if (failed) {
    const reason = errorSummary(
      typeof errorText === 'string' && errorText ? errorText : output,
    );
    return (
      <Line destructive icon={<Terminal className='size-4 shrink-0' />}>
        {reason
          ? t('luongDuyet.ai.bash.failedWith', { reason })
          : t('luongDuyet.ai.bash.failed')}
      </Line>
    );
  }

  const running = state !== 'output-available';
  const icon = running ? (
    <Loader2 className='size-4 shrink-0 animate-spin' />
  ) : (
    <Terminal className='size-4 shrink-0' />
  );
  if (parsed.kind === 'flow')
    return <FlowLine type={parsed.first} running={running} icon={icon} />;
  return (
    <Line icon={icon}>
      {t(`luongDuyet.ai.bash.${parsed.kind}${running ? 'Running' : ''}`, {
        number: parsed.second ?? '',
      })}
    </Line>
  );
}
