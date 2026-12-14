import { AskAgentButton } from '@nocobase/app-plugin-agents/client';
import { useTranslation } from '@nocobase/i18n/client';
import { type ReactElement } from 'react';

import { useFlowAiDoor } from './flow/ai.js';

/**
 * "Hỏi AI" on a stuck run (docs/design/luong-duyet-dag.md, 5b.2): opens the chat panel with the flow of the run's type
 * pinned, and the question in the composer with the document number so the tool `approval_run_status` knows which
 * document. It is never sent on its own. Where the person may not chat or the application has no chat model there is
 * no button at all, never a disabled one: the condition is `useFlowAiDoor(...).ask`, the same as on the flow page.
 */
export function RunAskAi({
  type,
  number,
  stuck,
}: {
  readonly type: string;
  readonly number: string;
  /** Only a stuck run has the button. */
  readonly stuck: boolean;
}): ReactElement | null {
  return stuck ? <Door type={type} number={number} /> : null;
}

/** Split from `RunAskAi` so a run that is not stuck never asks the server whether a chat model exists. */
function Door({
  type,
  number,
}: {
  readonly type: string;
  readonly number: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const door = useFlowAiDoor(false);
  if (!door.ask) return null;
  return (
    <AskAgentButton
      size='default'
      data-run-ask-ai=''
      prompt={t('luotChay.ai.prompt', { number })}
      context={{
        kind: 'approvalFlow',
        id: type,
        label: t('luotChay.ai.context', { number }),
      }}
    >
      {t('luotChay.ai.ask')}
    </AskAgentButton>
  );
}
