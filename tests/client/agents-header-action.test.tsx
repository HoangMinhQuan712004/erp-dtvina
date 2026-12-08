// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The ✦ button (client/agents/agent-header-action.tsx): shown to someone with an agent to chat with or who manages
// agents, hidden for everyone else, and hidden while the agent list is still loading.
const state = vi.hoisted(() => ({
  agents: undefined as undefined | readonly { id: string }[],
  manages: false,
}));

vi.mock('@nocobase/app-plugin-agents/client', () => ({
  AgentHeaderButton: () => <button data-testid='agent-header-button' />,
}));
vi.mock('@nocobase/app-plugin-agents/client/chat', () => ({
  useChatAgents: () => ({ data: state.agents }),
  useSetting: (item: string, action: string) =>
    item === 'agents.agents' && action === 'manage' && state.manages,
}));

import { AgentHeaderAction } from '../../client/agents/agent-header-action.js';

describe('AgentHeaderAction', () => {
  beforeEach(() => {
    state.agents = undefined;
    state.manages = false;
  });
  afterEach(() => vi.clearAllMocks());

  it('is hidden for a person with no agent to chat with', () => {
    state.agents = [];
    render(<AgentHeaderAction />);
    expect(screen.queryByTestId('agent-header-button')).toBeNull();
  });

  it('is hidden while the agent list loads', () => {
    render(<AgentHeaderAction />);
    expect(screen.queryByTestId('agent-header-button')).toBeNull();
  });

  it('is shown when at least one agent can be chatted with', () => {
    state.agents = [{ id: 'online' }];
    render(<AgentHeaderAction />);
    expect(screen.getByTestId('agent-header-button')).toBeTruthy();
  });

  it('is shown to someone who manages agents even before any agent exists', () => {
    state.agents = [];
    state.manages = true;
    render(<AgentHeaderAction />);
    expect(screen.getByTestId('agent-header-button')).toBeTruthy();
  });
});
