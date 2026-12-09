"""The financial statement forms of Phu luc 2 of Thong tu 133/2016/TT-BTC -> one JSON file per form.

usage: python3 -I tt133_forms.py <full.txt> <out-dir>
Rows are written as the form prints them (order, words, code, the formula in brackets under a row). `howTo` is added by tt133_howto.py.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt133_common import PAGE_HEADER, SOURCE_DOCS, die, read_lines, write_json

lines = read_lines(sys.argv[1])
out_dir = sys.argv[2]

p2 = next(i for i, l in enumerate(lines) if l.strip() == 'PHỤ LỤC 2')
p3 = next(i for i, l in enumerate(lines) if i > p2 and l.strip() == 'PHỤ LỤC 3')
region = lines[p2:p3]

FORM_LINE = re.compile(r'^Đơn vị báo cáo:.*?Mẫu số\s+([A-Z0-9a-z]+\s*-\s*[A-Z]+)\s*$')
TABLE_HEAD = re.compile(r'^\s*1\s+(2\s+3|B\s)')  # the numbering row of the table head
CODE_ONLY = re.compile(r'^\s*(\d{2,3})\s*$')
ROW = re.compile(r'^(?P<label>.*?\S)\s{2,}(?P<code>\d{2,3})(?:\s+(?P<neg>\(\.\.\.\)\s+\(\.\.\.\)))?\s*$')
FORMULA = re.compile(r'^\s*\((\d{2,3}\s*=.*)\)\s*$')
HEAD_CELLS = re.compile(r'^\s*(Mã|số|minh|CHỈ TIÊU|Chỉ tiêu|Thuyết|Năm|nay|trước|Số|cuối năm|đầu năm|Số cuối|Số đầu|năm|Mã số|Thuyết minh|Số\s+Số)\b')


def starts_row(text):
    t = text.strip()
    return bool(re.match(r'^([IVX]+\.|[A-Z]\.|\d+\.|[-+] |TỔNG CỘNG|Lưu chuyển|Tiền và|Ảnh hưởng|Trong đó|- Trong)', t)) or t.isupper()


def parse(chunk):
    rows = []
    pending = None  # a label printed alone, its code on a line below
    for raw in chunk:
        if PAGE_HEADER.match(raw) or not raw.strip():
            continue
        if HEAD_CELLS.match(raw) or TABLE_HEAD.match(raw) or re.match(r'^\s*1\s+2\s+3', raw) or re.match(r'^\s*1\s{3,}2\s', raw):
            continue
        m = ROW.match(raw)
        c = CODE_ONLY.match(raw)
        f = FORMULA.match(raw)
        if c and pending is not None:
            pending['code'] = c.group(1)
            rows.append(pending)
            pending = None
        elif m and starts_row(m.group('label')):
            if pending is not None:  # a heading with no code, printed before this row
                rows.append(pending)
                pending = None
            rows.append({'code': m.group('code'), 'name': m.group('label').strip()})
        elif m and rows:  # a continuation of the previous label carrying the code (the label broke over two lines)
            die('code on a continuation line: %r' % raw)
        elif f and rows and pending is None:
            rows[-1].setdefault('formula', f.group(1))
        elif f and pending is not None:
            die('formula before code: %r' % raw)
        elif rows and raw.strip() and not starts_row(raw) and pending is None:
            rows[-1]['name'] += ' ' + raw.strip()
        else:
            if pending is not None:  # a heading with no code
                rows.append(pending)
            pending = {'code': None, 'name': raw.strip()}
    if pending is not None:
        rows.append(pending)
    return rows


# The forms in order of appearance: the "Đơn vị báo cáo" line carries the form number.
starts = [i for i, l in enumerate(region) if FORM_LINE.match(l.strip())]
forms = []
for n, i in enumerate(starts):
    form_id = re.sub(r'\s+', '', FORM_LINE.match(region[i].strip()).group(1))
    j = starts[n + 1] if n + 1 < len(starts) else len(region)
    block = region[i:j]
    title = next(l.strip() for l in block if l.strip().startswith(('BÁO CÁO', 'BẢN THUYẾT MINH', 'BẢNG CÂN ĐỐI')))
    sub = [l.strip() for l in block if l.strip().startswith('(Áp dụng') or l.strip().startswith('(Theo phương pháp')]
    # the table: from the numbering row to the signature block
    k0 = next((k for k, l in enumerate(block) if re.match(r'^\s*(1\s+2\s+3|1\s{3,}2\s|A\s+B\s+1)', l)), None)
    k1 = next((k for k, l in enumerate(block) if 'Lập, ngày' in l or l.strip().startswith('NGƯỜI LẬP BIỂU')), len(block))
    forms.append((form_id, title, sub, block, k0, k1))


COLUMNS_BALANCE = ['CHỈ TIÊU', 'Mã số', 'Thuyết minh', 'Số cuối năm', 'Số đầu năm']
COLUMNS_RESULT = ['CHỈ TIÊU', 'Mã số', 'Thuyết minh', 'Năm nay', 'Năm trước']
COLUMNS_CASH = ['Chỉ tiêu', 'Mã số', 'Thuyết minh', 'Năm nay', 'Năm trước']
COLUMNS_F01 = ['Số hiệu tài khoản', 'Tên tài khoản', 'Số dư đầu kỳ Nợ', 'Số dư đầu kỳ Có', 'Số phát sinh trong kỳ Nợ', 'Số phát sinh trong kỳ Có', 'Số dư cuối kỳ Nợ', 'Số dư cuối kỳ Có']

PAGES = {}


def notes_of(block, k1):
    out = []
    started = False
    for l in block[k1:]:
        if PAGE_HEADER.match(l) or not l.strip():
            continue
        if l.strip().startswith('Ghi chú'):
            started = True
            rest = l.strip()[len('Ghi chú:'):].strip()
            if rest:
                out.append(rest)
            continue
        if started:
            if re.match(r'^\s*(\d+\.\s+(Báo cáo|Bản thuyết|Bảng)|[IVX]+\.\s+BIỂU MẪU)', l):
                break
            if re.match(r'^\(\d+\)', l.strip()) or not out:
                out.append(l.strip())
            else:
                out[-1] += ' ' + l.strip()
    return out


def file_of(form_id, sub):
    name = form_id.lower().replace('-', '-')
    name = re.sub(r'^(b0\d[ab]?)-?(dnn|dnnklt|dnsn)$', r'\1-\2', name)
    if form_id == 'B03-DNN':
        return 'b03-dnn-direct' if 'trực tiếp' in sub[0] else 'b03-dnn-indirect'
    return name


def parse_b09(form_id, title, sub, block):
    """B09 is a text form with tables in it: every printed line is kept as it is (cells split where the print leaves 3 or more spaces)."""
    out = []
    started = False
    for raw in block:
        if PAGE_HEADER.match(raw) or not raw.strip():
            continue
        t = raw.strip()
        if not started:
            if re.match(r'^[IVX]+\. ', t):
                started = True
            else:
                continue
        if 'Lập, ngày' in t or t.startswith('NGƯỜI LẬP BIỂU'):
            break
        if re.match(r'^\d+$', t):
            continue
        out.append({'indent': len(raw) - len(raw.lstrip()), 'cells': re.split(r'\s{3,}', t)})
    lines = [{'order': n, 'indent': o['indent'], 'cells': o['cells']} for n, o in enumerate(out, 1)]
    return {
        'form': form_id,
        'title': title,
        'subtitle': sub[0].strip('()') if sub else None,
        'formLine': 'Mẫu số ' + form_id.replace('-', ' - '),
        'issuedLine': 'Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính',
        'source': {'documents': [dict(SOURCE_DOCS[0], pages='Phụ lục 2')], 'verifiedAgainst': None},
        'note': 'Mỗi phần tử của `lines` là một dòng in của mẫu, theo thứ tự; `cells` tách ở chỗ bản in cách từ 3 khoảng trắng trở lên (cột của bảng). Dòng bị ngắt do khổ giấy vẫn là các dòng riêng.',
        'lines': lines,
    }


count = {}
for form_id, title, sub, block, k0, k1 in forms:
    if k0 is None:
        write_json(os.path.join(out_dir, file_of(form_id, sub) + '.json'), parse_b09(form_id, title, sub, block))
        print(file_of(form_id, sub), 'b09')
        continue
    chunk = block[k0 + 1:k1]
    if form_id == 'F01-DNN':
        rows = []
    else:
        rows = parse(chunk)
    for n, r in enumerate(rows, 1):
        r['order'] = n
        inline = re.search(r'\s*\((\d{2,3}\s*=[^)]*)\)\s*$', r['name'])
        if inline:  # the formula the form prints in brackets after the label or under it
            r['formula'] = r.get('formula') or inline.group(1)
            r['name'] = r['name'][:inline.start()]
        if r.get('formula'):
            r['formula'] = re.sub(r'\s*([=+\-])\s*', r' \1 ', r['formula']).strip()
    cols = COLUMNS_F01 if form_id == 'F01-DNN' else COLUMNS_BALANCE if form_id.startswith('B01') else COLUMNS_CASH if form_id.startswith('B03') else COLUMNS_RESULT
    data = {
        'form': form_id if form_id != 'B03-DNN' else 'B03-DNN',
        'title': title,
        'subtitle': sub[0].strip('()') if sub else None,
        'formLine': 'Mẫu số ' + re.sub(r'(?<=\w)-(?=\w)', ' - ', form_id).replace('B01a', 'B01a').replace('F01', 'F01'),
        'issuedLine': 'Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính',
        'source': {'documents': [dict(SOURCE_DOCS[0], pages='Phụ lục 2')], 'verifiedAgainst': None},
        'columns': cols,
        'rows': [{'order': r['order'], 'code': r['code'], 'name': r['name'], 'note': None, 'formula': r.get('formula'), 'howTo': None} for r in rows],
        'notes': notes_of(block, k1),
    }
    fname = file_of(form_id, sub)
    write_json(os.path.join(out_dir, fname + '.json'), data)
    print(fname, len(rows), 'rows')
