// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ may: true }));

vi.mock('@nocobase/i18n/client', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { source?: string }) =>
      options?.source !== undefined ? `${key}|${options.source}` : key,
  }),
}));
vi.mock('@nocobase/app-plugin-authorization/client', () => ({
  useCan: () => ({ can: state.may }),
}));

import {
  ReportQuestions,
  ReportToolCard,
} from '../../client/agents/report-cards.js';

const card = (part: Record<string, unknown>) =>
  render(
    <ReportToolCard
      toolName='accounting_aging'
      part={part as never}
      message={{} as never}
      context={{} as never}
    />,
  );

// The report card and the sample questions of the chat (client/agents/report-cards.tsx).
describe('ReportToolCard', () => {
  it('reads "Đã đọc" with the source and says when the answer was cut', () => {
    card({
      state: 'output-available',
      output: { source: 'Báo cáo "Sổ cái" của ERP', truncated: true },
    });
    expect(
      screen.getByText('pageTabs.ai.chat.read|Báo cáo "Sổ cái" của ERP'),
    ).toBeTruthy();
    expect(screen.getByText('pageTabs.ai.chat.truncated')).toBeTruthy();
  });

  it('reads a result delivered as a JSON string', () => {
    card({
      state: 'output-available',
      output: JSON.stringify({ source: 'Báo cáo "Cân đối phát sinh" của ERP' }),
    });
    expect(
      screen.getByText(
        'pageTabs.ai.chat.read|Báo cáo "Cân đối phát sinh" của ERP',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('pageTabs.ai.chat.truncated')).toBeNull();
  });

  it('shows a waiting line while reading and a failure line on error', () => {
    const first = card({ state: 'input-available' });
    expect(screen.getByText('pageTabs.ai.chat.reading')).toBeTruthy();
    first.unmount();
    card({ state: 'output-error' });
    expect(screen.getByText('pageTabs.ai.chat.failed')).toBeTruthy();
  });
});

describe('ReportQuestions', () => {
  it('puts a question in the box without sending it', () => {
    state.may = true;
    const insert = vi.fn();
    render(<ReportQuestions agentId={null} insertText={insert} />);
    fireEvent.click(screen.getByText('pageTabs.ai.chat.questions.payable'));
    expect(insert).toHaveBeenCalledWith('pageTabs.ai.chat.questions.payable');
  });

  it('is not shown to someone who may not read the reports', () => {
    state.may = false;
    const { container } = render(
      <ReportQuestions agentId={null} insertText={() => undefined} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
