// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import viLuongDuyet from '../../client/locales/luong-duyet/vi-VN.js';

// The line under the last message of a run that went quiet (client/agents/message-tail.tsx).
const state = vi.hoisted(() => ({
  running: true,
  lastId: 'm1',
  ai: {} as Record<string, unknown>,
}));

vi.mock('@nocobase/i18n/client', () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) => {
      const found = key
        .replace(/^luongDuyet\.ai\./u, '')
        .split('.')
        .reduce<unknown>(
          (node, step) => (node as Record<string, unknown> | undefined)?.[step],
          state.ai,
        );
      return typeof found === 'string'
        ? found.replace(/\{\{(\w+)\}\}/gu, (_, name: string) =>
            String(values[name] ?? ''),
          )
        : key;
    },
  }),
}));
vi.mock('@nocobase/app-plugin-agents/client/chat', () => ({
  chatIsRunning: () => state.running,
  useChatPanel: () => ({ conversationId: 'c1' }),
  useConversation: () => ({ data: { execution: { status: 'running' } } }),
  useConversationMessages: () => ({ items: [{ id: state.lastId }] }),
  useChatStream: () => undefined,
}));

state.ai = (viLuongDuyet as unknown as { ai: Record<string, unknown> }).ai;

import { MessageWithTail } from '../../client/agents/message-tail.js';

afterEach(() => {
  vi.useRealTimers();
  state.running = true;
  state.lastId = 'm1';
});

const Default = () => <li>message</li>;
const message = (parts: unknown[], role = 'assistant') => ({
  id: 'm1',
  role,
  parts,
});
const view = (parts: unknown[], extra: Record<string, unknown> = {}) => (
  <ul>
    <MessageWithTail
      Default={Default as never}
      message={message(parts) as never}
      {...extra}
    />
  </ul>
);
const done = { type: 'dynamic-tool', state: 'output-available' };

describe('the line under a quiet run', () => {
  it('shows "Đang làm tiếp" and counts the seconds since the message last changed', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(view([done]));
    expect(
      container.querySelector('[data-slot="message-tail"]')?.textContent,
    ).toBe('Đang làm tiếp');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(
      container.querySelector('[data-slot="message-tail"]')?.textContent,
    ).toBe('Đang làm tiếp4 giây');
    // The message changed (a new part): the count starts again.
    rerender(view([done, { type: 'text', state: 'done', text: 'x' }]));
    expect(
      container.querySelector('[data-slot="message-tail"]')?.textContent,
    ).toBe('Đang làm tiếp');
  });

  it('is hidden while text is written or a tool runs, when the run ended, for another message, and in a read-only view', () => {
    const none = (parts: unknown[], extra: Record<string, unknown> = {}) => {
      const { container, unmount } = render(view(parts, extra));
      const found = container.querySelector('[data-slot="message-tail"]');
      unmount();
      return found;
    };
    // Before the first visible part the plugin says it is thinking.
    expect(none([])).toBeNull();
    expect(none([{ type: 'text', state: 'streaming' }])).toBeNull();
    expect(
      none([{ type: 'dynamic-tool', state: 'input-available' }]),
    ).toBeNull();
    expect(none([done], { readOnly: true })).toBeNull();
    state.running = false;
    expect(none([done])).toBeNull();
    state.running = true;
    state.lastId = 'm2';
    expect(none([done])).toBeNull();
  });
});
