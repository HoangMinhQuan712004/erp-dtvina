import type { Finding } from './checks/helpers.ts';

export type Row = Finding & {
  screen: string;
  tab: string;
  width: number;
  theme: 'light' | 'dark';
  mode: 'view' | 'edit';
  image?: string;
};
export type UnitLog = {
  screen: string;
  pass: string;
  ok: boolean;
  /** Why a screen could not be opened or measured. */
  note?: string;
  tabs: string[];
  measured: number;
  ms: number;
};

const RULE_TITLE: Record<string, string> = {
  '1': 'Luật 1: mỗi chiều trạng thái một chip',
  '5': 'Luật 5: tab nói số đếm',
  '10': 'Luật 10: cột thuộc tính không có thẻ',
  '10b':
    'Mục 10b: danh mục giữ nguyên (cấu hình cột, kéo cột, cột cuối, thanh cuộn)',
  '16': 'Luật 16: đoạn dài căn trái',
  '17': 'Luật 17: mỗi thông tin một lần',
  '18': 'Luật 18: trường vô nghĩa không vẽ',
  '20': 'Luật 20: cỡ chữ trong thang',
  '21': 'Luật 21: màu theo token',
  '22': 'Luật 22: không cắt chữ, kích thước hàng',
  '23': 'Luật 23: ô nhập một chiều cao',
  '24': 'Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập',
  '25': 'Luật 25: tệp và bình luận là tab',
  '26': 'Luật 26: biểu tượng lucide',
  table: 'Bảng: không gì vượt ô, cột tên ≥ 13rem',
  touch: 'Vùng chạm ≥ 44px (768, 390)',
  scroll: 'Hai cột cuộn độc lập',
  page: 'Lỗi trang (console, 5xx)',
};
const ruleOrder = (r: string) => {
  const n = parseFloat(r);
  return Number.isNaN(n)
    ? 100 + r.charCodeAt(0)
    : n + (r.endsWith('b') ? 0.5 : 0);
};

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Two findings are the same defect when they differ only by width, theme or mode: the table lists it once with where it shows. */
function mergeAcrossWidths(rows: Row[]) {
  const map = new Map<
    string,
    { row: Row; where: Set<string>; count: number }
  >();
  for (const r of rows) {
    const key = [
      r.screen,
      r.tab,
      r.rule,
      r.check,
      r.msg.replace(/\d+/g, '#'),
      r.selector,
      r.mode,
    ].join('|');
    const where = `${r.width}${r.theme === 'dark' ? 'd' : ''}`;
    const g = map.get(key);
    if (g) {
      g.where.add(where);
      g.count = Math.max(g.count, r.count ?? 1);
    } else
      map.set(key, { row: r, where: new Set([where]), count: r.count ?? 1 });
  }
  return Array.from(map.values());
}

export function renderReport(input: {
  date: string;
  base: string;
  rows: Row[];
  units: UnitLog[];
  screens: number;
  combos: number;
  seconds: number;
  created: string[];
  notMeasured: string[];
}): string {
  const { rows, units } = input;
  const merged = mergeAcrossWidths(rows);
  const byRule = new Map<string, typeof merged>();
  for (const m of merged) {
    const list = byRule.get(m.row.rule) ?? [];
    list.push(m);
    byRule.set(m.row.rule, list);
  }
  const rules = Array.from(byRule.keys()).sort(
    (a, b) => ruleOrder(a) - ruleOrder(b),
  );
  const lines: string[] = [];
  lines.push(`# Báo cáo máy chấm giao diện, ${input.date}`);
  lines.push('');
  lines.push(
    `Chạy trên ${input.base}. ${input.screens} màn, ${input.combos} tổ hợp (màn × tab × độ rộng × giao diện × chế độ), ${Math.round(input.seconds / 60)} phút. ` +
      `${merged.length} lỗi riêng biệt (đã gộp hàng lặp và độ rộng), ${merged.filter((m) => !m.row.suspect).length} chắc chắn, ${merged.filter((m) => m.row.suspect).length} nghi.`,
  );
  lines.push('');
  lines.push('## Tổng số lỗi theo luật');
  lines.push('');
  lines.push('| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |');
  lines.push('| --- | ---: | ---: | ---: | ---: |');
  for (const rule of rules) {
    const list = byRule.get(rule) ?? [];
    lines.push(
      `| ${cell(RULE_TITLE[rule] ?? rule)} | ${list.length} | ${list.filter((m) => !m.row.suspect).length} | ${list.filter((m) => m.row.suspect).length} | ${list.reduce((a, m) => a + m.count, 0)} |`,
    );
  }
  lines.push('');
  lines.push('## Tổng số lỗi theo màn');
  lines.push('');
  const byScreen = new Map<string, typeof merged>();
  for (const m of merged) {
    const list = byScreen.get(m.row.screen) ?? [];
    list.push(m);
    byScreen.set(m.row.screen, list);
  }
  const screenOrder = Array.from(byScreen.entries()).sort(
    (a, b) => b[1].length - a[1].length,
  );
  lines.push('| Màn | Lỗi | Chắc chắn | Luật vi phạm |');
  lines.push('| --- | ---: | ---: | --- |');
  for (const [screen, list] of screenOrder) {
    lines.push(
      `| ${cell(screen)} | ${list.length} | ${list.filter((m) => !m.row.suspect).length} | ${Array.from(
        new Set(list.map((m) => m.row.rule)),
      )
        .sort((a, b) => ruleOrder(a) - ruleOrder(b))
        .join(', ')} |`,
    );
  }
  const failed = units.filter((u) => !u.ok);
  lines.push('');
  lines.push('## Màn không mở được hoặc không đo được');
  lines.push('');
  if (failed.length === 0) lines.push('Không có.');
  for (const u of failed)
    lines.push(`- ${u.screen} (${u.pass}): ${u.note ?? 'không rõ'}`);
  lines.push('');
  lines.push('## Bản ghi do máy chấm tạo');
  lines.push('');
  if (input.created.length === 0) lines.push('Không tạo bản ghi nào.');
  for (const c of input.created) lines.push(`- ${c}`);
  lines.push('');
  lines.push('## Luật chưa đo được bằng máy');
  lines.push('');
  for (const n of input.notMeasured) lines.push(`- ${n}`);
  lines.push('');
  lines.push('## Chi tiết');
  for (const rule of rules) {
    lines.push('');
    lines.push(`### ${RULE_TITLE[rule] ?? rule}`);
    lines.push('');
    lines.push(
      '| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |',
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    const list = (byRule.get(rule) ?? []).sort((a, b) =>
      a.row.screen.localeCompare(b.row.screen),
    );
    for (const m of list) {
      const r = m.row;
      const widths = Array.from(m.where)
        .sort((a, b) => parseInt(b) - parseInt(a))
        .join(', ');
      lines.push(
        `| ${cell(r.screen)} | ${cell(r.tab)} | ${widths} | ${r.mode === 'edit' ? 'soạn' : 'xem'} | ${r.suspect ? '(nghi) ' : ''}${cell(r.msg)}${m.count > 1 ? ` (×${m.count})` : ''}${r.other ? ` [vị trí 2: ${cell(r.other.selector)}]` : ''} | \`${cell(r.selector)}\` | ${r.rect.x},${r.rect.y},${r.rect.w},${r.rect.h} | ${r.image ? `[ảnh](${r.image})` : ''} |`,
      );
    }
  }
  lines.push('');
  return lines.join('\n');
}
