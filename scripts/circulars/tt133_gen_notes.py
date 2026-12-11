"""Sinh server/accounting/notes/tt133-note-forms.ts: cấu trúc ba mẫu Bản thuyết minh B09 của Thông tư 133/2016 (B09-DNN, B09-DNNKLT, B09-DNSN)
từ tests/fixtures/circulars/tt133/b09-*.json (docs/design/accounting-fields/bctc-bo-sung.md mục 2). Chữ của từng dòng, thứ tự, bảng và cột
là chữ của mẫu; không sửa tay tệp sinh ra. Chạy ở gốc dự án: python3 -I scripts/circulars/tt133_gen_notes.py."""
import json
import os

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FIX = os.path.join(ROOT_DIR, 'tests/fixtures/circulars/tt133')
OUT = os.path.join(ROOT_DIR, 'server/accounting/notes/tt133-note-forms.ts')
FORMS = [('b09dnn', 'b09-dnn.json'), ('b09dnnklt', 'b09-dnnklt.json'), ('b09dnsn', 'b09-dnsn.json')]


def q(value):
    return json.dumps(value, ensure_ascii=False)


def main():
    out = [
        '// Sinh bởi scripts/circulars/tt133_gen_notes.py từ tests/fixtures/circulars/tt133/b09-*.json (không sửa tay).',
        '// Chữ, thứ tự, bảng và cột là của mẫu B09 trong Thông tư 133/2016/TT-BTC.',
        "import type { NoteForm } from './note-types.js';",
        '',
        'export const TT133_NOTE_FORMS: readonly NoteForm[] = [',
    ]
    for key, file in FORMS:
        d = json.load(open(os.path.join(FIX, file), encoding='utf8'))
        out.append('  {')
        out.append(f'    key: {q(key)},')
        out.append(f"    form: {q(d['form'])},")
        out.append(f"    formLine: {q(d['formLine'])},")
        out.append(f"    issuedLine: {q(d['issuedLine'])},")
        out.append('    rows: [')
        for r in d['rows']:
            cols = len(r['values']) if r['values'] else 0
            out.append('      { ' + ', '.join([
                f"order: {r['order']}", f"type: {q(r['type'])}", f"level: {r['level']}", f"number: {q(r['number'])}",
                f"name: {q(r['name'])}", f"table: {q(r['table'])}", f"cols: {cols}"]) + ' },')
        out.append('    ],')
        out.append('    tables: [')
        for t in d['tables']:
            # Nhóm cột ghi theo chỉ số của cột (như TT99, nơi tên cột lặp lại dưới hai nhóm).
            groups = t['columnGroups'] and [
                {'label': g['label'], 'columns': [t['columns'].index(c) for c in g['columns']]} for g in t['columnGroups']]
            out.append('      { ' + ', '.join([
                f"id: {q(t['id'])}", f"title: {q(t['title'])}", f"firstColumn: {q(t['firstColumn'])}", f"columns: {q(t['columns'])}",
                f"columnGroups: {q(groups)}", f"bordered: {q(t['bordered'])}"]) + ' },')
        out.append('    ],')
        out.append('  },')
    out += ['];', '']
    open(OUT, 'w', encoding='utf8').write('\n'.join(out))
    print('ok')


main()
