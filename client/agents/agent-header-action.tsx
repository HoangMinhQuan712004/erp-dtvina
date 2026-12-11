import { AgentHeaderButton } from '@nocobase/app-plugin-agents/client';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import type { ComponentProps, ReactElement } from 'react';

// Registers the report cards and the sample questions of the chat (docs/design/lam-lai-ai.md, mục 8).
import './ui.js';

/**
 * The header's ✦ button, shown only to someone who can use it (`headerActionOverrides` on `agent`).
 *
 * The plugin shows ✦ to every signed-in person and leaves an unusable chat to answer 403 later. Here it shows to a person
 * holding "Dùng trợ lý AI" (`erp.assistant` `use`, the permission the server checks before any chat starts or is fed,
 * `server/agents/chat-access.ts`) or managing agents (`agents.agents` manage, who opens it to read how to set a model
 * up). Both answers are false while loading, so the button never flashes in and out. See `.agents/rules/agents.md`.
 */
export function AgentHeaderAction(
  props: ComponentProps<typeof AgentHeaderButton>,
): ReactElement | null {
  const mayChat = useCan({
    resource: { type: 'settings', id: 'erp.assistant' },
    action: 'use',
  }).can;
  const manages = useSetting('agents.agents', 'manage');
  if (!mayChat && !manages) return null;
  return <AgentHeaderButton {...props} />;
}
