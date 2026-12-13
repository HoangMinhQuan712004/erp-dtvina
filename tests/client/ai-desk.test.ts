import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import aiEn from '../../client/locales/ai-desk/en-US';
import aiVi from '../../client/locales/ai-desk/vi-VN';
import aiZh from '../../client/locales/ai-desk/zh-CN';
import { PAGE_TABS } from '../../client/lib/page-tabs';
import {
  costGap,
  costText,
  niceTicks,
  averageDurationMs,
  placesOf,
  presetRange,
  previousRange,
  skillPreview,
  stackDay,
  stackKeys,
  tickDigits,
  topPeople,
  unpricedRuns,
} from '../../client/pages/settings/ai/model';
import {
  machineLook,
  serviceLook,
  toolLook,
} from '../../client/pages/settings/ai/looks';

const DIR = join(__dirname, '../../client/pages/settings/ai');

function flatten(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe('khu AI: chữ', () => {
  it('ba ngôn ngữ có cùng bộ khoá', () => {
    const vi = flatten(aiVi).sort();
    expect(flatten(aiEn).sort()).toEqual(vi);
    expect(flatten(aiZh).sort()).toEqual(vi);
  });

  it('mọi khoá aiDesk.* trong mã nguồn đều có chữ', () => {
    const have = new Set(flatten(aiVi));
    const known = (key: string) =>
      have.has(key) ||
      have.has(`${key}_one`) ||
      have.has(`${key}_other`) ||
      [...have].some((item) => item.startsWith(`${key}.`));
    const source = readdirSync(DIR)
      .map((file) => readFileSync(join(DIR, file), 'utf8'))
      .join('\n');
    const used = [...source.matchAll(/aiDesk\.([A-Za-z0-9_.]+)/g)]
      .map((match) => match[1] ?? '')
      .filter((key) => key !== '' && !key.endsWith('.'));
    expect(used.filter((key) => !known(key))).toEqual([]);
  });

  it('không dùng dấu chấm giữa để ngăn thông tin', () => {
    for (const locale of [aiVi, aiEn, aiZh])
      expect(JSON.stringify(locale)).not.toContain('·');
  });
});

describe('khu AI: dải tab', () => {
  it('bốn tab, dịch vụ mô hình nằm trong Nơi chạy', () => {
    const strip = PAGE_TABS.find((item) => item.key === 'ai');
    expect(strip?.tabs.map((tab) => tab.page)).toEqual([
      'agents',
      'runtimes',
      'skills',
      'usage',
    ]);
  });
});

describe('khu AI: logic thuần', () => {
  const runner = (status: string) => ({ status }) as never;

  it('Nơi chạy: có runner trực tuyến hoặc dịch vụ bật thì dùng được', () => {
    expect(placesOf([runner('online')], []).kind).toBe('ready');
    expect(placesOf([], [{ enabled: true }]).kind).toBe('ready');
    expect(placesOf([runner('offline')], [{ enabled: false }]).kind).toBe(
      'offline',
    );
    expect(placesOf([runner('revoked')], []).kind).toBe('none');
    expect(placesOf([], []).kind).toBe('none');
  });

  it('chi phí: có số thì hiện tiền, không có thì null', () => {
    expect(costText({ USD: 14.2 }, 'en-US')).toBe('$14.20');
    expect(costText(null, 'en-US')).toBeNull();
    expect(costText({}, 'en-US')).toBeNull();
  });

  it('ô chi phí trống nói vì sao: gói thuê bao hoặc chưa có giá', () => {
    const row = { cost: null, runs: 3, pricedRuns: 0 };
    expect(costGap(row, true)).toBe('plan');
    expect(costGap(row, false)).toBe('unpriced');
    expect(costGap({ cost: null, runs: 0, pricedRuns: 0 }, false)).toBeNull();
    expect(
      costGap({ cost: { USD: 1 }, runs: 3, pricedRuns: 3 }, true),
    ).toBeNull();
  });

  it('trục biểu đồ: không hai vạch trùng chữ, vạch cao nhất không thấp hơn cột cao nhất', () => {
    for (const max of [0.03, 0.2, 1.2, 14.2, 900, 123456]) {
      const ticks = niceTicks(max);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      const digits = tickDigits(ticks);
      const text = ticks.map((tick) => tick.toFixed(digits));
      expect(new Set(text).size).toBe(text.length);
    }
  });

  it('khoảng ngày: 7 ngày gồm hôm nay và 6 ngày trước', () => {
    const now = new Date(2026, 11, 12);
    expect(presetRange('7d', now)).toEqual({
      from: '2026-12-06',
      to: '2026-12-12',
    });
    expect(presetRange('today', now)).toEqual({
      from: '2026-12-12',
      to: '2026-12-12',
    });
    expect(presetRange('month', now).from).toBe('2026-12-01');
  });

  it('người dùng nhiều nhất: bỏ người chưa chạy, nhiều lượt trước', () => {
    const rows = [
      { key: 'a', runs: 0 },
      { key: 'b', runs: 2 },
      { key: 'c', runs: 9 },
    ] as never;
    expect(topPeople(rows, 2).map((row) => row.key)).toEqual(['c', 'b']);
  });

  it('so sánh: tháng này so với tháng trước nguyên tháng, khoảng khác so với khoảng liền trước cùng độ dài', () => {
    expect(
      previousRange('month', { from: '2026-12-01', to: '2026-12-13' }),
    ).toEqual({ from: '2026-11-01', to: '2026-11-30', month: 11 });
    expect(
      previousRange('month', { from: '2026-01-01', to: '2026-01-05' }),
    ).toEqual({ from: '2025-12-01', to: '2025-12-31', month: 12 });
    expect(
      previousRange('7d', { from: '2026-12-07', to: '2026-12-13' }),
    ).toEqual({ from: '2026-11-30', to: '2026-12-06' });
  });

  it('lượt chưa tính tiền và thời gian trung bình: không bịa số khi chưa có lượt nào', () => {
    expect(unpricedRuns({ runs: 10, pricedRuns: 7 })).toBe(3);
    expect(unpricedRuns({ runs: 2, pricedRuns: 5 })).toBe(0);
    expect(averageDurationMs({ runs: 4, durationMs: 8000 })).toBe(2000);
    expect(averageDurationMs({ runs: 0, durationMs: 0 })).toBeNull();
  });

  it('biểu đồ chồng: hai agent nhiều lượt nhất có màu riêng, phần còn lại gộp vào "khác"', () => {
    const rows = [
      { key: 'a', name: 'A', runs: 5 },
      { key: 'b', name: 'B', runs: 50 },
      { key: 'c', name: 'C', runs: 20 },
      { key: '', name: null, runs: 9 },
    ];
    const keys = stackKeys(rows);
    expect(keys.named.map((item) => item.key)).toEqual(['b', 'c']);
    expect(keys.hasOther).toBe(true);
    expect(stackKeys(rows.slice(0, 2)).hasOther).toBe(false);
    const point = {
      day: '2026-12-01',
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cost: null,
      series: [
        {
          key: 'b',
          inputTokens: 10,
          outputTokens: 5,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          cost: null,
        },
        {
          key: 'a',
          inputTokens: 1,
          outputTokens: 1,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          cost: null,
        },
        {
          key: 'x',
          inputTokens: 2,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          cost: null,
        },
      ],
    };
    expect(stackDay(point as never, keys, 'tokens')).toEqual({
      parts: [15, 0],
      other: 4,
    });
  });

  it('xem trước Skill: bỏ phần đầu tệp, cắt ở 7 dòng và đếm số dòng còn lại', () => {
    const text = `---\nname: doc-bao-cao\ndescription: x\n---\n\n${Array.from({ length: 10 }, (_, i) => `dòng ${i + 1}`).join('\n')}\n`;
    const preview = skillPreview(text);
    expect(preview.lines).toHaveLength(7);
    expect(preview.lines[0]).toBe('dòng 1');
    expect(preview.more).toBe(3);
    expect(skillPreview('---\nname: a\n---\n')).toEqual({ lines: [], more: 0 });
  });

  it('biểu tượng: công cụ khác nhau có biểu tượng khác nhau, máy khác loại khác biểu tượng', () => {
    expect(toolLook('claude').icon).not.toBe(toolLook('codex').icon);
    expect(toolLook(null).tone).toBe('teal');
    expect(machineLook('darwin').icon).not.toBe(machineLook('win32').icon);
    expect(serviceLook('ollama').icon).not.toBe(serviceLook('openai').icon);
  });
});
