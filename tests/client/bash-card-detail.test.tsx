// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import viLuongDuyet from '../../client/locales/luong-duyet/vi-VN.js';

// The detail of the runner's `Bash` card (client/agents/bash-card.tsx, bash-detail.tsx): the line is a button that opens the
// command and its result in a dialog; the sentence comes from the agent's `description`, else from the command's text; a
// command seen running counts its seconds, history does not.
const words = vi.hoisted(() => ({ ai: {} as Record<string, unknown> }));

vi.mock('@nocobase/i18n/client', () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) => {
      const found = key
        .replace(/^luongDuyet\.ai\./u, '')
        .split('.')
        .reduce<unknown>(
          (node, step) => (node as Record<string, unknown> | undefined)?.[step],
          words.ai,
        );
      return typeof found === 'string'
        ? found.replace(/\{\{(\w+)\}\}/gu, (_, name: string) =>
            String(values[name] ?? ''),
          )
        : key;
    },
  }),
}));
vi.mock('../../client/pages/settings/process/data.js', () => ({
  useProcessTypes: () => ({ data: { data: [] } }),
}));

words.ai = (viLuongDuyet as unknown as { ai: Record<string, unknown> }).ai;

import { BashCard } from '../../client/agents/bash-card.js';
import { inferCommand, resultText } from '../../client/agents/bash-command.js';

const element = (part: Record<string, unknown>) => (
  <BashCard
    toolName='Bash'
    part={
      {
        type: 'dynamic-tool',
        toolName: 'Bash',
        toolCallId: 'x',
        ...part,
      } as never
    }
    message={{} as never}
    context={{} as never}
  />
);

afterEach(() => {
  vi.useRealTimers();
});

describe('the detail of a command', () => {
  it('opens the command and its result, JSON indented, from the line', () => {
    const { container } = render(
      element({
        state: 'output-available',
        input: { command: 'erp2 approval types' },
        output: '{"data":[{"type":"a"}]}',
      }),
    );
    const line = screen.getByRole('button', {
      name: 'Xem chi tiết: Đã xem các loại chứng từ có luồng duyệt',
    });
    expect(container.querySelector('[data-slot="bash-detail"]')).toBeNull();
    fireEvent.click(line);
    const detail = document.querySelector('[data-slot="bash-detail"]');
    expect(detail?.textContent).toContain('erp2 approval types');
    expect(detail?.textContent).toContain(
      '"data": [\n    {\n      "type": "a"',
    );
    expect(screen.getByRole('button', { name: 'Sao chép' })).toBeTruthy();
    expect(screen.getByText('Lệnh')).toBeTruthy();
    expect(screen.getByText('Kết quả')).toBeTruthy();
  });

  it('puts the failure at the head of the result, and "Đang chạy" while it runs', () => {
    render(
      element({
        state: 'output-error',
        input: { command: 'ls /nope' },
        errorText: 'Exit code 2\nls: cannot access',
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Xem chi tiết: Lệnh lỗi/u }),
    );
    const detail = document.querySelector('[data-slot="bash-detail"]');
    expect(detail?.querySelector('.text-destructive')?.textContent).toBe(
      'Lệnh lỗi: ls: cannot access',
    );
  });

  it('says "Đang chạy" in the result of a command with no output yet', () => {
    render(
      element({ state: 'input-available', input: { command: 'sleep 9' } }),
    );
    fireEvent.click(screen.getByRole('button'));
    expect(
      document.querySelector('[data-slot="bash-detail"]')?.textContent,
    ).toContain('Đang chạy');
  });
});

describe('the sentence of a command that is not erp2 approval', () => {
  const text = (input: Record<string, unknown>, state = 'output-available') => {
    const { container, unmount } = render(
      element({ state, input, output: 'ok' }),
    );
    const line = container.textContent ?? '';
    unmount();
    return line;
  };

  it('prefers the description the agent gave', () => {
    expect(
      text({ command: 'cat > a.json', description: 'Ghi tệp đề xuất luồng' }),
    ).toBe('Ghi tệp đề xuất luồng');
  });

  it('infers writing and reading a file, listing, processing, and shows the head of an unknown command', () => {
    expect(text({ command: 'cat <<EOF > de-xuat.json' })).toBe(
      'Đã ghi tệp de-xuat.json',
    );
    expect(text({ command: 'echo hi | tee -a /tmp/x/out.txt' })).toBe(
      'Đã ghi tệp out.txt',
    );
    expect(text({ command: 'head -n 20 /tmp/log.txt' })).toBe(
      'Đã xem tệp log.txt',
    );
    expect(text({ command: 'ls -la' })).toBe('Đã xem thư mục');
    expect(text({ command: 'jq .a x.json' })).toBe('Đã xử lý dữ liệu');
    expect(text({ command: 'git status' })).toBe('Đã chạy lệnhgit status');
    expect(text({ command: 'git status' }, 'input-available')).toBe(
      'Đang chạy lệnhgit status',
    );
    expect(inferCommand(`curl ${'x'.repeat(100)}`).head).toHaveLength(40);
    expect(inferCommand('cat a > /dev/null').kind).not.toBe('writeFile');
  });

  it('cuts a result at 20,000 characters and says so', () => {
    const cut = resultText('x'.repeat(20_001));
    expect(cut.cut).toBe(true);
    expect(cut.text).toHaveLength(20_000);
    expect(resultText('plain').cut).toBe(false);
  });
});

describe('the seconds of a command seen running', () => {
  it('counts while it runs and keeps the time when it ends', () => {
    vi.useFakeTimers();
    const running = element({
      state: 'input-available',
      input: { command: 'sleep 9', description: 'Chờ' },
    });
    const { container, rerender } = render(running);
    expect(container.textContent).toBe('Chờ');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(container.textContent).toBe('Chờ3 giây');
    expect(container.querySelector('.tabular-nums')).not.toBeNull();
    rerender(
      element({
        state: 'output-available',
        input: { command: 'sleep 9', description: 'Chờ' },
        output: 'ok',
      }),
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(container.textContent).toBe('Chờ3 giây');
  });

  it('has no counter in history (first drawn finished)', () => {
    vi.useFakeTimers();
    const { container } = render(
      element({
        state: 'output-available',
        input: { command: 'ls' },
        output: 'a',
      }),
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(container.textContent).toBe('Đã xem thư mục');
  });
});
