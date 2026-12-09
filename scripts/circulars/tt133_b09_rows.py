"""Builds the structured `rows` and `tables` of the three B09 files (Ban thuyet minh) of Thong tu 133/2016/TT-BTC from their `lines`.

usage: python3 -I tt133_b09_rows.py <dir with the form JSON files>

`lines` stays as it is (the printed lines of the Cong bao text layer, the reference). `rows` is the logical layout:
one row per printed item (a printed item that wraps over several lines is one row; `lineOrders` lists the lines it came from).
`tables` lists every table of the form with its columns, so a table is rebuilt from `tables` + the rows whose `table` is its id.
The header lines of the tables that print their column heads over several lines are not rows: the heads are in `tables[].columns`
(a head cell that the print splits over lines, e.g. "Số / đầu năm", is joined). Heads were read from the page images, not from the text layer.
The checks of the page images (2026-12-09) are noted in each file under `source.verifiedAgainst`.

Row keys: order, type, level, number, code (always null), note (always null), name (printed text, with its number or dash),
table (id or null), values (the printed value cells of the line, e.g. ["...", "..."], or null), lineOrders.
type: section (I., II. ...), part (a free-text part the accountant writes: its label), tableTitle (the printed title of a table, with its heads),
tableGroup (a bold group row inside a table), tableRow, tableTotal ("Cộng"), tableLabel (a label line inside a table that has no value cells),
text (printed text that is not a part to fill: e.g. the "Đơn vị tính" line, the guidance under a table).
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt133_common import write_json

PAIRS = {'Cuối năm Đầu năm': ['Cuối năm', 'Đầu năm'], 'Năm nay Năm trước': ['Năm nay', 'Năm trước']}
HEAD_WORDS = {'Cuối năm', 'Đầu năm', 'Năm nay', 'Năm trước'}
NEW_ITEM = re.compile(r'^([IVX]+\.|\d+\.|[a-zđ]\)|[-+]\s|Trong đó|\(Chi tiết|\(Tùy|Cộng|Tuyên bố|Các khoản tiền|Đơn vị tính)')

EQUITY = ['Vốn góp của chủ sở hữu', 'Thặng dư vốn cổ phần', 'Vốn khác của chủ sở hữu', 'Cổ phiếu quỹ', 'Chênh lệch tỷ giá',
          'LNST thuế chưa phân phối và các quỹ', 'Cộng']
FIXED = ['Số dư đầu năm', 'Tăng trong năm', 'Giảm trong năm', 'Số dư cuối năm']
INVEST = ['Số đầu năm', 'Tăng trong năm', 'Giảm trong năm', 'Số cuối năm']  # B09-DNN table 6 prints "Số đầu năm", not "Số dư đầu năm"
TAX = ['Đầu năm', 'Số phải nộp trong năm', 'Số đã thực nộp trong năm', 'Cuối năm']
LOAN = ['Cuối năm', 'Tăng trong năm', 'Giảm trong năm', 'Đầu năm']
LOAN_GROUPS = [{'label': 'Trong năm', 'columns': ['Tăng trong năm', 'Giảm trong năm']}]
EQUITY_GROUPS = [{'label': 'Các khoản mục thuộc vốn chủ sở hữu', 'columns': EQUITY}]
EQUITY_LETTERS = ['A', '1', '2', '3', '4', '5', '6', '7']

# Tables whose heads print over several lines or that are drawn as bordered grids: their columns are read from the page images.
# titleOrders: the lines of the title; drop: the printed head lines (not rows); rows: the line orders of the table body.
MANUAL = {
    'b09-dnn': [
        {'id': 'V.5', 'titleOrders': [89, 90], 'firstColumn': 'Khoản mục', 'columns': FIXED, 'drop': [91, 92, 93, 96, 97, 98], 'rows': list(range(94, 109)), 'bordered': True},
        {'id': 'V.6', 'titleOrders': [114], 'firstColumn': 'Khoản mục', 'columns': INVEST, 'drop': [115, 116, 117], 'rows': list(range(118, 130)), 'bordered': True},
        {'id': 'V.10', 'titleOrders': [158], 'titleCell0': True, 'columns': TAX, 'drop': [159, 160, 161, 162], 'rows': [163, 164]},
        {'id': 'V.11', 'titleOrders': [165], 'titleCell0': True, 'columns': LOAN, 'groups': LOAN_GROUPS, 'drop': [166], 'rows': list(range(167, 175))},
        {'id': 'V.13', 'titleOrders': [180, 181], 'partLine': True, 'firstColumn': 'Nội dung', 'columns': EQUITY, 'groups': EQUITY_GROUPS, 'letters': EQUITY_LETTERS,
         'drop': list(range(182, 193)), 'rows': [193, 194, 195, 196], 'bordered': True},
    ],
    'b09-dnnklt': [
        {'id': 'V.5', 'titleOrders': [84, 85], 'firstColumn': 'Khoản mục', 'columns': FIXED, 'drop': [86, 87, 88], 'rows': [89, 90, 91, 92], 'bordered': True},
        {'id': 'V.6', 'titleOrders': [97], 'titleCell0': True, 'columns': LOAN, 'groups': LOAN_GROUPS, 'drop': [98], 'rows': list(range(99, 105))},
        {'id': 'V.8', 'titleOrders': [118], 'titleCell0': True, 'columns': TAX, 'drop': [119, 120, 121], 'rows': [122, 123]},
        {'id': 'V.9', 'titleOrders': [124], 'titleCell0': True, 'columns': ['Cuối năm', 'Đầu năm'], 'drop': [125], 'rows': list(range(126, 130))},
        {'id': 'V.10', 'titleOrders': [130, 131], 'partLine': True, 'firstColumn': 'Chỉ tiêu', 'columns': EQUITY, 'groups': EQUITY_GROUPS, 'letters': EQUITY_LETTERS,
         'drop': list(range(132, 141)), 'rows': [141, 142, 143, 144], 'bordered': True},
    ],
    'b09-dnsn': [
        {'id': 'IV.4', 'titleOrders': [30], 'titleCell0': True, 'columns': TAX, 'drop': [31, 32, 33], 'rows': [34, 35]},
    ],
}
# Printed lines inside a manual table that continue the cell of the line above (a wrapped cell).
MERGE = {'b09-dnn': {123, 126, 127, 173}, 'b09-dnnklt': {103}}
# Lines inside an automatic table that are printed text (full width), not table rows.
TEXT_LINES = {'b09-dnn': {87, 88}, 'b09-dnnklt': {81, 82}}
# A printed header line with only head words: it heads the table of the next line.
HEAD_ONLY = {'b09-dnn': {72}}


def split_title(cells):
    """(name, head columns) of a line whose first cell holds the title and the next cells (or the same cell) the column heads."""
    name = cells[0]
    heads = []
    m = re.match(r'^(.*?)\s+(Cuối năm Đầu năm|Năm nay Năm trước)$', name)
    if m:
        name = m.group(1)
        heads = PAIRS[m.group(2)]
    rest = cells[1:]
    if rest and all(c in HEAD_WORDS or c in PAIRS for c in rest):
        for c in rest:
            heads += PAIRS.get(c, [c])
    return name, heads


def number_of(name):
    m = re.match(r'^([IVX]+\.|\d+\.|[a-zđ]\)|[-+])\s', name)
    return m.group(1) if m else None


def build(form, doc):
    key = form
    manual = MANUAL.get(key, [])
    manual_by_row = {}
    for t in manual:
        for o in t['titleOrders'] + t['drop'] + t['rows']:
            manual_by_row[o] = t
    lines = doc['lines']
    # 1. logical lines: a printed line that wraps (indent 0, not the start of an item) joins the previous one.
    logical = []
    for ln in lines:
        text = ln['cells'][0] if ln['cells'] else ''
        if ln['indent'] == 0 and logical and not NEW_ITEM.match(text) and (ln['order'] not in manual_by_row or ln['order'] in MERGE.get(key, ())):
            prev = logical[-1]
            prev['orders'].append(ln['order'])
            prev['cells'][0] = prev['cells'][0] + ' ' + text
            if len(ln['cells']) > 1 and len(prev['cells']) == 1:
                prev['cells'] += ln['cells'][1:]
            continue
        logical.append({'orders': [ln['order']], 'indent': ln['indent'], 'cells': list(ln['cells'])})
    rows, tables = [], []
    cur = None          # the open table
    roman = None
    pending_head = None
    drop = set()
    for t in manual:
        drop.update(t['drop'])
    manual_titles = {t['titleOrders'][0]: t for t in manual}
    for t in manual:
        for o in t['titleOrders'][1:]:
            drop.add(o)
    for item in logical:
        o0 = item['orders'][0]
        cells = item['cells']
        name = cells[0] if cells else ''
        if all(o in drop for o in item['orders']):
            if o0 in HEAD_ONLY.get(key, ()):
                pass
            continue
        if o0 in HEAD_ONLY.get(key, ()):
            pending_head = [x for c in cells for x in PAIRS.get(c, [c])]
            continue
        cells = [x for c in cells for x in (c.split() if set(c.split()) == {'...'} else [c])]  # "... ..." printed as one cell
        values = cells[1:] if len(cells) > 1 else None
        blank = bool(cells) and all(c in ('...', '(...)') for c in cells)  # a printed row of value cells only
        if blank:
            name, values = '', list(cells)
        row = {'type': None, 'level': None, 'number': number_of(name) if name else None, 'code': None, 'note': None, 'name': name or None,
               'table': None, 'values': values, 'lineOrders': item['orders']}
        if o0 in manual_titles:
            t = manual_titles[o0]
            titles = [x for x in lines if x['order'] in t['titleOrders']]
            title = ' '.join(x['cells'][0] for x in titles)
            if t.get('titleCell0') or t.get('partLine'):
                title = titles[0]['cells'][0]
            row.update(name=title, number=number_of(title), type='tableTitle', level=2, table=t['id'], values=None, lineOrders=t['titleOrders'][:1] if t.get('partLine') or t.get('titleCell0') else t['titleOrders'])
            tables.append({'id': t['id'], 'title': title, 'firstColumn': t.get('firstColumn'), 'columns': t['columns'],
                           'columnGroups': t.get('groups'), 'columnLetters': t.get('letters'), 'bordered': bool(t.get('bordered')), 'titleRow': None})
            cur = {'id': t['id'], 'manual': t}
            rows.append(row)
            tables[-1]['titleRow'] = len(rows)
            if t['id'] == 'V.13' or t['id'] == 'V.10' and key == 'b09-dnnklt':
                # the second title line ("a) Bảng đối chiếu ...") is a part label printed above the grid.
                sub = [x for x in lines if x['order'] == t['titleOrders'][1]][0]['cells'][0]
                rows.append({'type': 'part', 'level': 3, 'number': number_of(sub), 'code': None, 'note': None, 'name': sub, 'table': t['id'],
                             'values': None, 'lineOrders': [t['titleOrders'][1]]})
            continue
        if o0 in manual_by_row and o0 in manual_by_row[o0]['rows']:
            t = manual_by_row[o0]
            if len(cells) == 1 and re.match(r'^([A-C]\.|[a-zđ]\)) ', name):
                row.update(type='tableGroup', level=3, table=t['id'], values=None)
            elif name == 'Cộng':
                row.update(type='tableTotal', level=3, table=t['id'])
            else:
                row.update(type='tableRow', level=4, table=t['id'])
            if t.get('bordered'):
                row['values'] = None  # bordered grids print empty cells
            rows.append(row)
            continue
        # automatic classification
        if re.match(r'^[IVX]+\. ', name):
            roman = name.split('.')[0]
            cur = None
            row.update(type='section', level=1, values=None)
            rows.append(row)
            continue
        if name.startswith('Đơn vị tính'):
            row.update(type='text', level=2)
            rows.append(row)
            continue
        if re.match(r'^\d+\. ', name):
            title, heads = split_title(cells)
            if pending_head and not heads:
                heads, pending_head = pending_head, None
            if heads:
                num = title.split('.')[0]
                tid = '%s.%s' % (roman, num)
                tables.append({'id': tid, 'title': title, 'firstColumn': None, 'columns': heads, 'columnGroups': None, 'columnLetters': None,
                               'bordered': False, 'titleRow': len(rows) + 1})
                cur = {'id': tid, 'manual': None}
                vals = [c for c in cells[1:] if c not in HEAD_WORDS and c not in PAIRS]
                row.update(name=title, type='tableTitle', level=2, table=tid, values=vals or None)
            else:
                cur = None
                row.update(type='part', level=2)
            rows.append(row)
            continue
        if cur and not cur['manual']:
            if o0 in TEXT_LINES.get(key, ()):
                row.update(type='text', level=3)
            elif name.startswith('Cộng'):
                row.update(type='tableTotal', level=3, table=cur['id'])
            elif blank:
                row.update(type='tableRow', level=3, table=cur['id'], name=None, number=None, values=list(cells))
            elif values:
                row.update(type='tableRow', level=3, table=cur['id'])
            else:
                row.update(type='tableLabel', level=3, table=cur['id'])
            rows.append(row)
            continue
        if name == 'Cộng' and cells[1:]:
            row.update(type='tableTotal', level=3)
        elif re.match(r'^[a-zđ]\) ', name):
            row.update(type='part', level=3)
        else:
            row.update(type='part', level=3 if number_of(name) else 2)
        rows.append(row)
    for i, r in enumerate(rows, 1):
        r['order'] = i
    ordered = []
    for r in rows:
        ordered.append({k: r[k] for k in ('order', 'type', 'level', 'number', 'code', 'note', 'name', 'table', 'values', 'lineOrders')})
    return ordered, tables


def main():
    root = sys.argv[1]
    for form in ('b09-dnn', 'b09-dnnklt', 'b09-dnsn'):
        path = os.path.join(root, form + '.json')
        doc = json.load(open(path, encoding='utf-8'))
        rows, tables = build(form, doc)
        covered = {o for r in rows for o in r['lineOrders']}
        dropped = {o for t in MANUAL.get(form, []) for o in t['drop']} | HEAD_ONLY.get(form, set())
        missing = [ln['order'] for ln in doc['lines'] if ln['order'] not in covered and ln['order'] not in dropped]
        assert not missing, (form, missing)
        doc['rows'] = rows
        doc['tables'] = tables
        write_json(path, doc)
        print(form, len(rows), 'rows', len(tables), 'tables')


if __name__ == '__main__':
    main()
