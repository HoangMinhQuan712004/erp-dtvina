// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The ✦ button (client/agents/agent-header-action.tsx): shown to someone holding "Dùng trợ lý AI" or managing agents,
// hidden for everyone else (and while those answers are still false).
const state = vi.hoisted(() => ({ mayChat: false, manages: false }));

vi.mock('@nocobase/app-plugin-agents/client', () => ({
  AgentHeaderButton: () => <button data-testid='agent-header-button' />,
  // `client/agents/ui.ts` registers the report cards and sample questions when this module loads.
  default: {
    toolRenderers: { add: () => () => undefined },
    slots: { emptyState: { add: () => () => undefined } },
    components: { replace: () => () => undefined },
  },
}));
vi.mock('@nocobase/app-plugin-agents/client/chat', () => ({
  useSetting: (item: string, action: string) =>
    item === 'agents.agents' && action === 'manage' && state.manages,
}));
vi.mock('@nocobase/app-plugin-authorization/client', () => ({
  useCan: (request: { resource: { id: string }; action: string }) => ({
    can:
      request.resource.id === 'erp.assistant' &&
      request.action === 'use' &&
      state.mayChat,
  }),
}));

import { AgentHeaderAction } from '../../client/agents/agent-header-action.js';

describe('AgentHeaderAction', () => {
  beforeEach(() => {
    state.mayChat = false;
    state.manages = false;
  });

  it('is hidden for a person with neither permission', () => {
    render(<AgentHeaderAction />);
    expect(screen.queryByTestId('agent-header-button')).toBeNull();
  });

  it('is shown to someone holding "Dùng trợ lý AI"', () => {
    state.mayChat = true;
    render(<AgentHeaderAction />);
    expect(screen.getByTestId('agent-header-button')).toBeTruthy();
  });

  it('is shown to someone who manages agents', () => {
    state.manages = true;
    render(<AgentHeaderAction />);
    expect(screen.getByTestId('agent-header-button')).toBeTruthy();
  });
});
