import { useApiClient } from '@nocobase/app-client';
import {
  useChatAgents,
  useSetting,
} from '@nocobase/app-plugin-agents/client/chat';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useEffect, useState } from 'react';

/**
 * The pages the personal settings menu leaves out: Agent while the person has no agent to talk to, API key while they
 * may make none and hold none. Asked only when the menu is drawn, never at every app open; both stay out until the
 * answer is there.
 */
export function useAbsentPages(): readonly string[] {
  const api = useApiClient();
  const mayChat = useCan({
    resource: { type: 'settings', id: 'erp.assistant' },
    action: 'use',
  }).can;
  const manages = useSetting('agents.agents', 'manage');
  const agents = useChatAgents(mayChat || manages);
  const [keys, setKeys] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .request<{ meta: { total: number; mayCreate: boolean } }>({
        path: 'apiKeys',
      })
      .then(
        ({ meta }) => {
          if (active) setKeys(meta.mayCreate || meta.total > 0);
        },
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, [api]);
  return [
    ...(agents.data?.length ? [] : ['agentPreferences']),
    ...(keys ? [] : ['apiKeysPersonal']),
  ];
}
