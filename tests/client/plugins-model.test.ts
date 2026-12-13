import { describe, expect, it } from 'vitest';

import technicalEn from '../../client/locales/technical/en-US';
import technicalVi from '../../client/locales/technical/vi-VN';
import technicalZh from '../../client/locales/technical/zh-CN';
import {
  commandsOf,
  counts,
  dependentsOf,
  halves,
  inFilter,
  PLUGIN_WHERE,
  pluginRows,
  reasonsOf,
  slugOf,
  stateOf,
} from '../../client/pages/settings/technical/plugins-model';

// Only the fields the model reads.
function view(name: string, over: Record<string, unknown> = {}) {
  return {
    packageName: `@nocobase/app-plugin-${name}`,
    name,
    enabled: true,
    issues: [],
    requires: [],
    optionalRequires: [],
    missingRequires: [],
    registrationUnknown: false,
    ...over,
  } as never;
}

describe('màn Plugin: dữ liệu', () => {
  it('khoá ngắn của gói bỏ phạm vi và tiền tố', () => {
    expect(slugOf('@nocobase/app-plugin-api-keys')).toBe('api-keys');
    expect(slugOf('@erp2/app-plugin-jobs-redis')).toBe('jobs-redis');
    expect(slugOf('erp2-app-plugin-queue-redis')).toBe('queue-redis');
    expect(slugOf('@acme/app-portal-shop')).toBe('shop');
  });

  it('trạng thái: đang dùng, cần xem, chưa bật, chưa rõ', () => {
    expect(stateOf(view('a'))).toBe('enabled');
    expect(stateOf(view('a', { issues: ['PARTIALLY_REGISTERED'] }))).toBe(
      'attention',
    );
    expect(stateOf(view('a', { missingRequires: ['x'] }))).toBe('attention');
    expect(stateOf(view('a', { enabled: false }))).toBe('disabled');
    // Plugin chưa bật mà thiếu plugin phụ thuộc là bước đầu của việc bật, không phải vấn đề.
    expect(stateOf(view('a', { enabled: false, missingRequires: ['x'] }))).toBe(
      'disabled',
    );
    expect(
      stateOf(view('a', { enabled: false, registrationUnknown: true })),
    ).toBe('unknown');
  });

  it('cần xem lên đầu, rồi đang dùng, rồi chưa bật; giữ thứ tự gốc trong mỗi nhóm', () => {
    const rows = pluginRows([
      view('off1', { enabled: false }),
      view('on1'),
      view('bad', { issues: ['PARTIALLY_REGISTERED'] }),
      view('on2'),
    ]);
    expect(rows.map((row) => row.slug)).toEqual(['bad', 'on1', 'on2', 'off1']);
    expect(counts(rows)).toEqual({ enabled: 3, disabled: 1, attention: 1 });
    expect(rows.filter((row) => inFilter(row, 'disabled'))).toHaveLength(1);
    expect(rows.filter((row) => inFilter(row, 'enabled'))).toHaveLength(3);
  });

  it('chia hai nửa, nửa đầu nhận dòng lẻ', () => {
    expect(halves([1, 2, 3, 4, 5])).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(halves([1])).toEqual([[1], []]);
  });

  it('lệnh: bật theo thứ tự phụ thuộc, plugin đang dùng có lệnh cập nhật và tắt', () => {
    const rows = pluginRows([
      view('base', { enabled: false }),
      view('top', {
        enabled: false,
        requires: ['@nocobase/app-plugin-base'],
        missingRequires: ['@nocobase/app-plugin-base'],
      }),
      view('live'),
    ]);
    const top = rows.find((row) => row.slug === 'top')!;
    const live = rows.find((row) => row.slug === 'live')!;
    expect(commandsOf(top, rows)).toEqual([
      { kind: 'register', line: 'pnpm nocobase plugin register base top' },
    ]);
    expect(commandsOf(live, rows).map((item) => item.line)).toEqual([
      'pnpm nocobase plugin update live',
      'pnpm nocobase plugin unregister live',
    ]);
  });

  it('plugin đang dùng mà có vấn đề thì thêm lệnh sửa đăng ký; chưa rõ thì không có lệnh', () => {
    const rows = pluginRows([
      view('bad', { issues: ['PARTIALLY_REGISTERED'] }),
      view('unknown', { enabled: false, registrationUnknown: true }),
    ]);
    expect(commandsOf(rows[0]!, rows).map((item) => item.kind)).toEqual([
      'register',
      'update',
      'unregister',
    ]);
    expect(commandsOf(rows[1]!, rows)).toEqual([]);
  });

  it('ai dựa vào plugin này: bắt buộc tách khỏi tuỳ chọn, chỉ tính plugin đang dùng', () => {
    const rows = pluginRows([
      view('core'),
      view('hard', { requires: ['@nocobase/app-plugin-core'] }),
      view('soft', {
        requires: ['@nocobase/app-plugin-core'],
        optionalRequires: ['@nocobase/app-plugin-core'],
      }),
      view('off', { enabled: false, requires: ['@nocobase/app-plugin-core'] }),
    ]);
    const dependents = dependentsOf(
      rows.find((row) => row.slug === 'core')!,
      rows,
    );
    expect(dependents.required.map((row) => row.slug)).toEqual(['hard']);
    expect(dependents.optional.map((row) => row.slug)).toEqual(['soft']);
  });

  it('lý do: thiếu plugin phụ thuộc chỉ tính khi plugin đang dùng', () => {
    const on = pluginRows([view('a', { missingRequires: ['x'] })])[0]!;
    const off = pluginRows([
      view('a', { enabled: false, missingRequires: ['x'] }),
    ])[0]!;
    expect(reasonsOf(on)).toEqual(['missingRequires']);
    expect(reasonsOf(off)).toEqual([]);
  });
});

describe('màn Plugin: chữ', () => {
  const slugs = (locale: {
    plugins: { v3: { names: Record<string, unknown> } };
  }) => Object.keys(locale.plugins.v3.names).sort();

  it('ba ngôn ngữ có cùng bộ plugin được đặt tên', () => {
    expect(slugs(technicalEn)).toEqual(slugs(technicalVi));
    expect(slugs(technicalZh)).toEqual(slugs(technicalVi));
  });

  it('mọi plugin có đường mở thì có tên màn đích trong ba ngôn ngữ', () => {
    for (const [slug, where] of Object.entries(PLUGIN_WHERE)) {
      if (typeof where === 'string') continue;
      for (const locale of [technicalVi, technicalEn, technicalZh]) {
        const names = locale.plugins.v3.names as Record<
          string,
          { where?: string }
        >;
        expect(Boolean(names[slug]?.where)).toBe(true);
      }
    }
  });
});
