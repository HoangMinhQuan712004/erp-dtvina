"""Sinh server/accounting/notes/tt99-note-forms.ts: cấu trúc hai mẫu Bản thuyết minh B09 năm của Thông tư 99/2025 (B09-DN, B09-DNKLT)
từ tests/fixtures/circulars/tt99/b09-*.json (docs/design/accounting-fields/bctc-bo-sung.md mục 2). Chữ của từng dòng, thứ tự, bảng, cột và
nhóm cột là của mẫu; không sửa tay tệp sinh ra. Chạy ở gốc dự án: python3 -I scripts/circulars/tt99_gen_notes.py, rồi prettier."""
import json
import os

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FIX = os.path.join(ROOT_DIR, 'tests/fixtures/circulars/tt99')
OUT = os.path.join(ROOT_DIR, 'server/accounting/notes/tt99-note-forms.ts')
FORMS = [('b09dn', 'b09-dn.json'), ('b09dnklt', 'b09-dnklt.json'), ('b09aq1', 'b09a-dn.json')]
# Cột ghi chữ chứ không ghi số ("Đối tượng nợ" của bảng nợ xấu).
TEXT_COLUMNS = {'Đối tượng nợ'}


def q(value):
    return json.dumps(value, ensure_ascii=False)


def main():
    out = [
        '// Sinh bởi scripts/circulars/tt99_gen_notes.py từ tests/fixtures/circulars/tt99/b09-*.json (không sửa tay).',
        '// Chữ, thứ tự, bảng và cột là của mẫu B09 trong Thông tư 99/2025/TT-BTC.',
        "import type { NoteForm } from './note-types.js';",
        '',
        'export const TT99_NOTE_FORMS: readonly NoteForm[] = [',
    ]
    for key, file in FORMS:
        d = json.load(open(os.path.join(FIX, file), encoding='utf8'))
        widths = {t['id']: len(t['columns']) for t in d['tables']}
        out.append('  {')
        out.append(f'    key: {q(key)},')
        out.append(f"    form: {q(d['form'])},")
        out.append(f"    formLine: {q(d['formLine'])},")
        out.append(f"    issuedLine: {q(d['issuedLine'])},")
        out.append('    rows: [')
        for r in d['rows']:
            # Một dòng của bảng có đủ ô theo bảng: mẫu in dấu chấm không đủ ở vài dòng (cột chữ, ô để trống), không phải bớt cột.
            cols = widths[r['table']] if r['type'] in ('tableRow', 'tableTotal') else 0
            out.append('      { ' + ', '.join([
                f"order: {r['order']}", f"type: {q(r['type'])}", f"level: {r['level']}", f"number: {q(r['number'])}",
                f"name: {q(r['name'])}", f"table: {q(r['table'])}", f"cols: {cols}"]) + ' },')
        out.append('    ],')
        out.append('    tables: [')
        for t in d['tables']:
            parts = [
                f"id: {q(t['id'])}", f"title: {q(t['title'])}", f"firstColumn: {q(t['firstColumn'])}", f"columns: {q(t['columns'])}",
                f"columnGroups: {q(t['columnGroups'])}", f"bordered: {q(t['bordered'])}"]
            text = [i for i, name in enumerate(t['columns']) if name in TEXT_COLUMNS]
            if text:
                parts.append(f'textColumns: {q(text)}')
            out.append('      { ' + ', '.join(parts) + ' },')
        out.append('    ],')
        out.append('  },')
    out += ['];', '']
    open(OUT, 'w', encoding='utf8').write('\n'.join(out))
    print('ok')


main()
