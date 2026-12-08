import { AgentHeaderButton } from '@nocobase/app-plugin-agents/client';
import {
  useChatAgents,
  useSetting,
} from '@nocobase/app-plugin-agents/client/chat';
import type { ComponentProps, ReactElement } from 'react';

/**
 * The header's ✦ button, shown only to someone who can use it (`headerActionOverrides` on `agent`).
 *
 * The plugin shows ✦ to every signed-in person and leaves an unusable chat to answer 403 later. Here it shows when the
 * person has at least one agent to talk to (`GET /api/agents/chatAgents`: the runner agents their roles may chat with,
 * and the application's own model agent once a default chat model is set; the panel reads the same query, so this adds
 * no request) or manages agents (`agents.agents` manage, who opens it to read how to set a model up). Until the list
 * has loaded nothing shows, so the button never flashes in and out. See `.agents/rules/agents.md`.
 */
export function AgentHeaderAction(
  props: ComponentProps<typeof AgentHeaderButton>,
): ReactElement | null {
  const agents = useChatAgents();
  const manages = useSetting('agents.agents', 'manage');
  if (!manages && !(agents.data && agents.data.length > 0)) return null;
  return <AgentHeaderButton {...props} />;
}
