// "Hỏi AI" on a stuck run (docs/design/luong-duyet-dag.md, 5b.2): present only for a stuck run whose viewer may chat and where a
// chat model exists; otherwise no button at all, never a disabled one.
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const chat = vi.hoisted(() => ({ available: true }));
vi.mock('@nocobase/app-plugin-agents/client/chat', async (original) => ({
  ...(await original<object>()),
  useChatPanel: () => ({
    available: chat.available,
    openChat: vi.fn(),
    closeChat: vi.fn(),
  }),
}));

// The plugin's own button hides itself through its internal provider; here it is a plain button so the test sees only
// whether the run asked for one.
vi.mock('@nocobase/app-plugin-agents/client', async (original) => ({
  ...(await original<object>()),
  AskAgentButton: ({ children }: { children: ReactNode }) => (
    <button type='button'>{children}</button>
  ),
}));

import enUS from '../../client/locales/en-US.js';
import { RunAskAi } from '../../client/pages/settings/process/run-ask-ai.js';

const namespace = '@nocobase/run-ask-ai-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

async function renderAsk(options: {
  stuck: boolean;
  model: boolean;
}): Promise<void> {
  await renderWithApp(
    <RunAskAi type='salesInvoice' number='HDM-1' stuck={options.stuck} />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return {
            data: {
              unrestricted: false,
              permissions: [
                {
                  resource: { type: 'settings', id: 'erp.assistant' },
                  actions: ['use'],
                },
              ],
            },
          };
        if (call.path === 'agents/models')
          return {
            data: options.model
              ? [
                  {
                    name: 's',
                    title: 'S',
                    provider: 'p',
                    models: [{ value: 'm' }],
                  },
                ]
              : [],
          };
        return { data: [] };
      }),
    },
  );
}

afterEach(() => {
  chat.available = true;
});

describe('Hỏi AI on a run', () => {
  it('shows for a stuck run when the viewer may chat and a model exists', async () => {
    await renderAsk({ stuck: true, model: true });
    expect(await screen.findByRole('button', { name: 'Ask AI' })).toBeTruthy();
  });

  it('shows nothing for a stuck run when no chat model is configured', async () => {
    await renderAsk({ stuck: true, model: false });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull(),
    );
  });

  it('shows nothing for a run that is not stuck', async () => {
    await renderAsk({ stuck: false, model: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
  });
});
