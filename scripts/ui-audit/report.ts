import type { Finding } from './checks/helpers.ts';

export type Row = Finding & {
  screen: string;
  tab: string;
  width: number;
  theme: 'light' | 'dark';
  mode: 'view' | 'edit';
  image?: string;
};
export type FontGroup = {
  image: string;
  screen: string;
  tab: string;
  width: number;
};

/** The images that are committed to git: those of the ten screens with most errors and one per font-size group; the rest stay on disk. */
export function committedImages(
  rows: Row[],
  fontGroups: Record<string, FontGroup>,
): Set<string> {
  const count = new Map<string, number>();
  for (const r of rows)
    if (r.rule !== 'staging')
      count.set(r.screen, (count.get(r.screen) ?? 0) + 1);
  const top = new Set(
    [...count.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([screen]) => screen),
  );
  const out = new Set<string>();
  for (const r of rows)
    if (r.image && top.has(r.screen) && r.check !== 'font') out.add(r.image);
  for (const g of Object.values(fontGroups)) out.add(g.image);
  return out;
}

export type UnitLog = {
  screen: string;
  pass: string;
  ok: boolean;
  /** Why a screen could not be opened or measured. */
  note?: string;
  tabs: string[];
  measured: number;
  ms: number;
  /** The screen could not be measured because staging answered 502/503 or did not load. */
  staging?: boolean;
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
  density: 'Mật độ: chiều cao điều khiển, lề ngăn, chữ mặc định',
  '21': 'Luật 21: màu theo token',
  '22': 'Luật 22: không cắt chữ, kích thước hàng',
  '23': 'Luật 23: ô nhập một chiều cao',
  '24': 'Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập',
  '25': 'Luật 25: bình luận là tab, không có Tệp đính kèm',
  '26': 'Luật 26: biểu tượng lucide',
  '27': 'Luật 27: không có cột trống',
  '28': 'Luật 28: chế độ xem không trộn ô nhập với chữ (nghi)',
  '29': 'Luật 29: không cắt chữ theo chiều dọc',
  '30': 'Luật 30: một căn dòng cho mỗi hàng bảng',
  '31': 'Luật 31: bảng trống nói cách thêm dòng',
  '32': 'Luật 32: ô sửa được trông sửa được, ô khoá trông bị khoá',
  table: 'Bảng: không gì vượt ô, cột tên ≥ 13rem',
  short: 'Khung bản ngắn (short-form.md): số đo, bảng, chân ngăn, cuộn',
  touch: 'Vùng chạm ≥ 44px (768, 390)',
  scroll: 'Hai cột cuộn độc lập',
  page: 'Lỗi trang (console, 5xx)',
  staging:
    'Staging không sẵn sàng (502/503 sau 3 lần thử): không phải lỗi của màn',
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
  fontGroups: Record<string, FontGroup>;
  inGit: Set<string>;
}): string {
  const { units } = input;
  // Rule 33 is a count of names, not an error of one screen: it has its own table below.
  const rows33 = input.rows.filter((r) => r.rule === '33');
  const rows = input.rows.filter((r) => r.rule !== '33');
  const imageLink = (image?: string) =>
    image
      ? `[ảnh](${image}) ${input.inGit.has(image) ? '(có trong git)' : '(chỉ trên đĩa)'}`
      : '';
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
  // Rule 20 by group, for the owner to decide: which sizes join the scale, which are fixed.
  const fontRows = rows.filter((r) => r.check === 'font' && r.group);
  lines.push('');
  lines.push(
    '## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)',
  );
  lines.push('');
  if (fontRows.length === 0) lines.push('Không có.');
  else {
    const groups = new Map<
      string,
      { count: number; screens: Set<string>; keys: Set<string>; row: Row }
    >();
    for (const r of fontRows) {
      const g = groups.get(r.group as string) ?? {
        count: 0,
        screens: new Set<string>(),
        keys: new Set<string>(),
        row: r,
      };
      const key = [r.screen, r.tab, r.mode].join('|');
      // The same screen at another width or theme holds the same element: counted once.
      if (!g.keys.has(key)) {
        g.keys.add(key);
        g.count += r.count ?? 1;
      }
      g.screens.add(r.screen);
      groups.set(r.group as string, g);
    }
    lines.push(
      '| Cỡ chữ | Thành phần (data-slot / thẻ) | Số phần tử | Số màn | Ví dụ chữ | Màn mẫu | Ảnh |',
    );
    lines.push('| --- | --- | ---: | ---: | --- | --- | --- |');
    const order = [...groups.entries()].sort((a, b) => b[1].count - a[1].count);
    for (const [group, g] of order) {
      const [size, kind] = group.split(' | ');
      const shot = input.fontGroups[group];
      lines.push(
        `| ${size} | ${cell(kind)} | ${g.count} | ${g.screens.size} | ${cell(g.row.sample ?? '')} | ${cell(shot?.screen ?? g.row.screen)} | ${imageLink(shot?.image ?? g.row.image)} |`,
      );
    }
  }
  lines.push('');
  lines.push('## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)');
  lines.push('');
  {
    // A screen's kind is its id without the record's type: `rec:<type>:draft` is a draft record, `approved` an approved one.
    const kindOf = (screen: string) => {
      const m = /:(draft|approved)$/.exec(screen);
      return m ? m[1] : 'khác';
    };
    const table = new Map<string, Map<string, Set<string>>>();
    for (const r of rows33) {
      if (!r.sample) continue;
      // The shortcut hint printed inside a button ("Lưu nháp" + "Ctrl S") is not part of its name.
      const sample = r.sample.replace(/\s*Ctrl\s*[A-Z]$/u, '');
      const key = `${kindOf(r.screen)} | ${r.group}`;
      const names = table.get(key) ?? new Map<string, Set<string>>();
      const screens = names.get(sample) ?? new Set<string>();
      screens.add(r.screen);
      names.set(sample, screens);
      table.set(key, names);
    }
    if (table.size === 0) lines.push('Không có số liệu.');
    else {
      lines.push('| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |');
      lines.push('| --- | --- | --- | ---: | --- | --- |');
      for (const [key, names] of [...table.entries()].sort()) {
        const [kind, what] = key.split(' | ');
        const differs = names.size > 1 ? `CÓ (${names.size} tên)` : 'không';
        for (const [name, screens] of [...names.entries()].sort(
          (a, b) => b[1].size - a[1].size,
        ))
          lines.push(
            `| ${kind} | ${what} | ${cell(name)} | ${screens.size} | ${cell([...screens].slice(0, 3).join(', '))} | ${differs} |`,
          );
      }
    }
  }
  const staging = units.filter((u) => u.staging);
  const failed = units.filter((u) => !u.ok && !u.staging);
  lines.push('');
  lines.push(
    '## Staging không sẵn sàng (không phải lỗi của màn, chạy lại khi staging ổn)',
  );
  lines.push('');
  if (staging.length === 0) lines.push('Không có.');
  for (const u of staging) lines.push(`- ${u.screen} (${u.pass})`);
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
      '| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |',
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
        `| ${cell(r.screen)} | ${cell(r.tab)} | ${widths} | ${r.mode === 'edit' ? 'soạn' : 'xem'} | ${r.suspect ? '(nghi) ' : ''}${cell(r.msg)}${m.count > 1 ? ` (×${m.count})` : ''}${r.other ? ` [vị trí 2: ${cell(r.other.selector)}]` : ''} | \`${cell(r.selector)}\` | ${r.rect.x},${r.rect.y},${r.rect.w},${r.rect.h} | ${imageLink(r.image)} |`,
      );
    }
  }
  lines.push('');
  return lines.join('\n');
}
