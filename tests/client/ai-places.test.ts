import { describe, expect, it } from 'vitest';

import {
  agentsOfService,
  planUsage,
  runnerOrder,
  runnerProblem,
  toolChips,
  windowOf,
} from '../../client/pages/settings/ai/model';

const NOW = Date.parse('2026-12-12T10:00:00Z');
const FUTURE = '2026-12-12T13:00:00Z';

// Only the fields the functions read; the rest of the runner is not their business.
function runner(over: Record<string, unknown>) {
  return {
    id: 'r1',
    name: 'may-an',
    status: 'online',
    tools: [{ kind: 'claude', authenticated: true }],
    enabledTools: null,
    quotaUsage: null,
    ...over,
  } as never;
}

function agent(over: Record<string, unknown>) {
  return {
    id: 'a1',
    name: 'Gemini · 2.5',
    status: 'enabled',
    source: 'runner',
    tool: 'gemini',
    modelEntries: [],
    runners: { names: [] },
    ...over,
  } as never;
}

describe('Nơi chạy: vấn đề của một runner', () => {
  it('runner mất kết nối: nêu agent không còn nơi chạy và số lượt đang chờ', () => {
    const problem = runnerProblem(
      runner({
        status: 'offline',
        tools: [
          { kind: 'gemini', authenticated: true },
          { kind: 'claude', authenticated: true },
        ],
      }),
      [
        agent({ id: 'g' }),
        // Một runner khác đang phục vụ: không bị kể.
        agent({
          id: 'c',
          name: 'Claude',
          tool: 'claude',
          runners: { names: ['vps'] },
        }),
        // Công cụ máy này không có: không bị kể.
        agent({ id: 'x', name: 'Codex', tool: 'codex' }),
        // Đã tắt: không bị kể.
        agent({ id: 'd', name: 'Gemini Flash', status: 'disabled' }),
      ],
      { g: 4, c: 9, x: 7 },
      NOW,
    );
    expect(problem).toEqual({
      kind: 'offline',
      agents: ['Gemini 2.5'],
      waiting: 4,
    });
  });

  it('runner đã thu hồi không có vấn đề; cần nâng cấp thì nói nâng cấp', () => {
    expect(
      runnerProblem(runner({ status: 'revoked' }), [], {}, NOW),
    ).toBeNull();
    expect(
      runnerProblem(runner({ status: 'upgrade_required' }), [], {}, NOW),
    ).toEqual({ kind: 'upgrade' });
  });

  it('hết hạn mức gói thắng chưa đăng nhập, và báo giờ mở lại sớm nhất', () => {
    const r = runner({
      tools: [
        { kind: 'claude', authenticated: true },
        { kind: 'opencode', authenticated: false },
      ],
      quotaUsage: [
        { tool: 'claude', window: '5h', exhausted: true, resetsAt: FUTURE },
        {
          tool: 'claude',
          window: 'weekly',
          usedPercent: 100,
          resetsAt: '2026-12-15T00:00:00Z',
        },
      ],
    });
    expect(runnerProblem(r, [], {}, NOW)).toEqual({
      kind: 'quota',
      tool: 'claude',
      resetsAt: new Date(FUTURE).toISOString(),
    });
    expect(toolChips(r, NOW)).toEqual([
      { tool: 'claude', state: 'quota' },
      { tool: 'opencode', state: 'signin' },
    ]);
  });

  it('dấu hết hạn mức đã qua giờ mở lại thì không còn tính', () => {
    const r = runner({
      quotaUsage: [
        {
          tool: 'claude',
          window: '5h',
          exhausted: true,
          resetsAt: '2026-12-12T09:00:00Z',
        },
      ],
    });
    expect(runnerProblem(r, [], {}, NOW)).toBeNull();
  });

  it('công cụ bị tắt trên runner thì không hiện chip và không gây vấn đề', () => {
    const r = runner({
      tools: [
        { kind: 'claude', authenticated: true },
        { kind: 'codex', authenticated: false },
      ],
      enabledTools: ['claude'],
    });
    expect(toolChips(r, NOW)).toEqual([{ tool: 'claude', state: 'ok' }]);
    expect(runnerProblem(r, [], {}, NOW)).toBeNull();
  });

  it('runner có vấn đề đứng đầu bảng, rồi theo tên', () => {
    const a = runner({ id: 'a', name: 'a-ok' });
    const b = runner({ id: 'b', name: 'b-bad' });
    const c = runner({ id: 'c', name: 'c-ok' });
    const problems = new Map([
      ['a', null],
      ['b', { kind: 'upgrade' as const }],
      ['c', null],
    ]);
    const sorted = [a, c, b].sort((x: never, y: never) =>
      runnerOrder(problems, x, y),
    );
    expect(sorted.map((item: { id: string }) => item.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });
});

describe('Nơi chạy: hạn mức gói và dịch vụ mô hình', () => {
  it('lấy gói đang dùng nhiều nhất, bỏ gói đã qua giờ mở lại và công cụ bị tắt', () => {
    const r = runner({
      tools: [
        { kind: 'claude', authenticated: true },
        { kind: 'codex', authenticated: true },
      ],
      enabledTools: ['claude'],
      quotaUsage: [
        { tool: 'claude', window: '5h', usedPercent: 40.4, resetsAt: FUTURE },
        {
          tool: 'claude',
          window: 'weekly',
          usedPercent: 71.6,
          resetsAt: FUTURE,
        },
        {
          tool: 'claude',
          window: '1h',
          usedPercent: 99,
          resetsAt: '2026-12-12T09:00:00Z',
        },
        { tool: 'codex', window: 'weekly', usedPercent: 95, resetsAt: FUTURE },
      ],
    });
    expect(planUsage(r, NOW)).toEqual({
      tool: 'claude',
      window: 'weekly',
      percent: 72,
    });
    expect(planUsage(runner({}), NOW)).toBeNull();
  });

  it('đọc được khoảng của hạn mức, lạ thì giữ nguyên chữ', () => {
    expect(windowOf('5h')).toEqual({ unit: 'hour', count: 5 });
    expect(windowOf('weekly')).toEqual({ unit: 'week' });
    expect(windowOf('daily')).toEqual({ unit: 'day' });
    expect(windowOf('per-fortnight')).toEqual({ unit: 'raw' });
  });

  it('agent dùng một dịch vụ: chỉ agent riêng của app có mô hình của dịch vụ đó', () => {
    const service = { models: [{ value: 'gpt-5' }, { value: 'gpt-5-mini' }] };
    const own = agent({
      name: 'Trợ lý trong app',
      source: 'system',
      tool: null,
      modelEntries: [{ tool: 'online', model: 'gpt-5' }],
    });
    // Cùng mã mô hình nhưng chạy bằng công cụ trên runner: không tính.
    const viaTool = agent({
      name: 'Codex',
      tool: 'codex',
      modelEntries: [{ tool: 'codex', model: 'gpt-5' }],
    });
    const off = agent({
      name: 'Tắt',
      status: 'disabled',
      source: 'system',
      tool: null,
      modelEntries: [{ tool: 'online', model: 'gpt-5' }],
    });
    expect(agentsOfService([own, viaTool, off], service)).toEqual([
      'Trợ lý trong app',
    ]);
  });
});
