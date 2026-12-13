import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

describe('khu AI: nối trang thay trang của plugin', () => {
  const overrides = read('client/route-overrides.ts');

  it.each([
    ['agents', 'overview'],
    ['runtimes', 'places'],
    ['models', 'models-redirect'],
    ['skills', 'skills'],
    ['usage', 'usage'],
  ])('route %s dùng trang %s và tệp có thật', (route, file) => {
    expect(overrides).toContain(`'@nocobase/app-plugin-agents:${route}'`);
    expect(overrides).toContain(`./client/pages/settings/ai/${file}'`);
    expect(existsSync(join(ROOT, `client/pages/settings/ai/${file}.tsx`))).toBe(
      true,
    );
  });

  it('không còn trang thử (spike)', () => {
    expect(overrides).not.toContain('spike');
    expect(existsSync(join(ROOT, 'client/pages/settings/ai/spike.tsx'))).toBe(
      false,
    );
  });

  it('trang cha có Outlet để route con của plugin (Thêm runner, Skill mới) còn mở được', () => {
    for (const file of ['places', 'skills'])
      expect(read(`client/pages/settings/ai/${file}.tsx`)).toContain(
        '<Outlet />',
      );
  });

  it('trang cũ /models chuyển sang Nơi chạy', () => {
    expect(read('client/pages/settings/ai/models-redirect.tsx')).toContain(
      "to='/settings/runtimes'",
    );
  });
});

describe('khu AI: quy tắc giao diện của chủ', () => {
  const dir = join(ROOT, 'client/pages/settings/ai');
  const files = readdirSync(dir).filter((name) => /\.tsx?$/.test(name));
  const source = (name: string) => readFileSync(join(dir, name), 'utf8');

  it('không dùng màu cứng', () => {
    for (const name of files)
      expect(source(name)).not.toMatch(
        /#[0-9a-fA-F]{6}\b|rgb\(|bg-(red|green|blue|yellow)-\d/,
      );
  });

  // Nguyên tắc 20 của vòng 3 (chủ, 2026-12-12): bảng agent của Tổng quan là DataTable đủ hành vi (cài đặt cột, kéo rộng cột,
  // sắp xếp), nên nó có tableId riêng; các bảng còn lại của khu AI chưa đổi.
  it('bảng agent, bảng Skill và bảng Mức sử dụng là DataTable có tableId riêng; Nơi chạy chưa đổi', () => {
    expect(source('overview.tsx')).toContain("tableId='settings.ai.agents'");
    expect(source('skills.tsx')).toContain("tableId='settings.ai.skills'");
    expect(source('usage-table.tsx')).toContain("tableId='settings.ai.usage'");
    expect(source('places.tsx')).not.toMatch(/tableId='settings/);
  });

  it('Skill và Mức sử dụng không tự vẽ bảng bằng thẻ table, không viền một cạnh, không dấu chấm giữa', () => {
    for (const name of ['skills.tsx', 'usage.tsx', 'usage-table.tsx']) {
      const text = source(name);
      expect(text).not.toContain('<table');
      expect(text).not.toMatch(
        /\b(border-l|border-r|border-t|border-b)-[2-9]\b/,
      );
      expect(text).not.toContain('·');
    }
  });

  it('chip trạng thái hình chữ nhật, không chấm', () => {
    expect(source('bits.tsx')).toContain('dot={false}');
    expect(source('bits.tsx')).toContain('rounded-md');
  });

  it('khung ngăn kéo: đầu một hàng, chân Huỷ và nút chính cùng bên phải', () => {
    const sheet = source('ai-sheet.tsx');
    expect(sheet).toContain('justify-end');
    expect(sheet).toContain('border-t');
  });

  it('khu AI không còn dải "Bắt đầu" dưới tab', () => {
    expect(existsSync(join(ROOT, 'client/components/ai-setup-band.tsx'))).toBe(
      false,
    );
    expect(read('client/components/page-strip-extras.tsx')).not.toContain(
      'AiSetupBand',
    );
  });
});
