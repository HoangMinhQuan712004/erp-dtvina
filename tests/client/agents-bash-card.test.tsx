// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import viLuongDuyet from '../../client/locales/luong-duyet/vi-VN.js';

// The one-line card of the runner's `Bash` tool (client/agents/bash-card.tsx): what an `erp2 approval ...` command did, in
// words, and never the JSON of the call.
const words = vi.hoisted(() => ({ ai: {} as Record<string, unknown> }));

vi.mock('@nocobase/i18n/client', () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) => {
      // A type's title is a translation key (client/locales/vi-VN.ts).
      if (key === 'accounting.purchaseInvoice.title') return 'Hoá đơn mua';
      const found = key
        .replace(/^luongDuyet\.ai\./u, '')
        .split('.')
        .reduce<unknown>(
          (node, step) => (node as Record<string, unknown> | undefined)?.[step],
          words.ai,
        );
      return typeof found === 'string'
        ? found.replace(
            /\{\{(\w+)\}\}/gu,
            (_, name: string) => values[name] ?? '',
          )
        : key;
    },
  }),
}));
vi.mock('../../client/pages/settings/process/data.js', () => ({
  useProcessTypes: () => ({
    data: {
      data: [
        { type: 'purchaseInvoice', title: 'accounting.purchaseInvoice.title' },
      ],
    },
  }),
}));

words.ai = (viLuongDuyet as unknown as { ai: Record<string, unknown> }).ai;

import { BashCard } from '../../client/agents/bash-card.js';

function card(part: Record<string, unknown>): string {
  const { container } = render(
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
    />,
  );
  return container.textContent ?? '';
}
const done = (command: string, output = '{"data":[]}') =>
  card({ state: 'output-available', input: { command }, output });

describe('the Bash card', () => {
  it('says what each approval command did', () => {
    expect(done('erp2 approval types')).toBe(
      'Đã xem các loại chứng từ có luồng duyệt',
    );
    expect(done('erp2 approval flow purchaseInvoice | head -c 500')).toBe(
      'Đã đọc luồng duyệt Hoá đơn mua',
    );
    expect(done('erp2 approval flow other')).toBe('Đã đọc luồng duyệt other');
    expect(done('erp2 approval route --file mau.json')).toBe(
      'Đã thử đường đi của chứng từ',
    );
    expect(done('erp2 approval status purchaseInvoice PI-0042')).toBe(
      'Đã xem lượt duyệt PI-0042',
    );
    expect(done('erp2 approval propose --file de-xuat.json > out.json')).toBe(
      'Đã tạo đề xuất luồng',
    );
  });

  it('says "Đang ..." with a spinner while the command has no output yet', () => {
    const { container } = render(
      <BashCard
        toolName='Bash'
        part={
          {
            type: 'dynamic-tool',
            toolName: 'Bash',
            toolCallId: 'x',
            state: 'input-available',
            input: { command: 'erp2 approval flow purchaseInvoice' },
          } as never
        }
        message={{} as never}
        context={{} as never}
      />,
    );
    expect(container.textContent).toBe('Đang đọc luồng duyệt Hoá đơn mua');
    expect(container.querySelector('.animate-spin')).not.toBeNull();
  });

  it('shows any other command by what its text says it does (the detail has the rest)', () => {
    expect(done('cat > de-xuat.json <<EOF')).toBe('Đã ghi tệp de-xuat.json');
    expect(done('echo {} > mau.json')).toBe('Đã ghi tệp mau.json');
    expect(done('node tao.js')).toBe('Đã xử lý dữ liệu');
    expect(done('ls')).toBe('Đã xem thư mục');
    expect(done('erp2 report trial-balance')).toBe(
      'Đã chạy lệnherp2 report trial-balance',
    );
  });

  it('shows a failure as one line "Lệnh lỗi" in the destructive colour', () => {
    const text = card({
      state: 'output-error',
      input: { command: 'erp2 approval flow x | python3 -c "..."' },
      errorText: 'Exit code 127\n/bin/sh: python3: not found',
    });
    expect(text).toBe('Lệnh lỗi: /bin/sh: python3: not found');
    const { container } = render(
      <BashCard
        toolName='Bash'
        part={
          {
            type: 'dynamic-tool',
            toolName: 'Bash',
            toolCallId: 'y',
            state: 'output-available',
            input: { command: 'ls' },
            output: 'Exit code 2\nls: cannot access',
          } as never
        }
        message={{} as never}
        context={{} as never}
      />,
    );
    expect(container.textContent).toBe('Lệnh lỗi: ls: cannot access');
    expect(container.querySelector('.text-destructive')).not.toBeNull();
  });

  it('cuts a long error to about 80 characters and keeps "Lệnh lỗi" when there is none', () => {
    const long = card({
      state: 'output-error',
      input: { command: 'ls' },
      errorText: 'x'.repeat(300),
    });
    expect(long.length).toBeLessThan(100);
    expect(
      card({ state: 'output-error', input: { command: 'ls' }, errorText: '' }),
    ).toBe('Lệnh lỗi');
  });

  it('never renders the raw JSON of the input or the output', () => {
    const text = done(
      'erp2 approval types',
      JSON.stringify({ data: [{ type: 'purchaseInvoice' }] }),
    );
    expect(text).not.toMatch(/[{}"]/u);
    expect(text).not.toContain('command');
  });
});
