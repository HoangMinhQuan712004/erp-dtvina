"""Draft tables for docs/design/accounting-fields/tt133.md, from the fixtures (the formula and accounts are the circular's; the source column is the proposal).

usage: python3 -I tt133_spec_tables.py <fixture dir> > tables.md
"""
import json
import os
import re
import sys

root = sys.argv[1]


def load(name):
    return json.load(open(os.path.join(root, name + '.json'), encoding='utf-8'))


def accounts_in(text):
    """The account numbers the guidance names in its "Số liệu" / "căn cứ" sentences."""
    found = []
    for sentence in re.split(r'(?<=[.;])\s+|\n', text or ''):
        if re.search(r'Số liệu|căn cứ|Chỉ tiêu này được (lập|lấy)|lấy từ sổ', sentence) and re.search(r'\bTK\b|Tài khoản', sentence):
            for m in re.finditer(r'\b(\d{3,5})\b', sentence):
                n = m.group(1)
                if n not in found and not n.startswith(('20', '19')) or (n in found):
                    if n not in found:
                        found.append(n)
    return found


def kind(row):
    t = row['howTo'] or ''
    if row.get('howToSameAs'):
        return 'như ' + row['howToSameAs']
    if row.get('formula') and 'Số liệu' not in t and 'căn cứ' not in t:
        return 'calculatedAmount'
    if re.search(r'mở (theo|cho) từng|chi tiết cho từng|chi tiết của TK 131|chi tiết của TK 331', t) and re.search(r'\b(131|331)\b', t):
        side = 'credit' if 'Có' in t.split('Số liệu')[-1][:80] else 'debit'
        return 'partyBalance(%s)' % side
    if 'phát sinh' in t:
        return 'plMovement / accountMovement'
    if re.search(r'số dư (Nợ|Có)', t):
        return 'accountData' if 'chi tiết' not in t else 'balanceBySide'
    if row['code'] and re.search(r'Mã số \d+ *[=+]', t):
        return 'calculatedAmount'
    return '(đọc hướng dẫn)'


def table(name, title):
    d = load(name)
    out = ['#### %s (`%s`)' % (title, d['form']), '', '| Thứ tự | Mã số | Chỉ tiêu (đúng chữ mẫu) | Công thức in trên mẫu | Tài khoản theo hướng dẫn | Loại dòng khuôn đề xuất |', '| --- | --- | --- | --- | --- | --- |']
    for r in d['rows']:
        out.append('| %s | %s | %s | %s | %s | %s |' % (
            r['order'], r['code'] or '—', r['name'].replace('|', '/'), r.get('formula') or '', ', '.join(accounts_in(r['howTo'])), kind(r) if r['code'] else 'dòng tiêu đề (blankLine/sectionBreak)'))
    return '\n'.join(out) + '\n'


for name, title in [
    ('b01a-dnn', 'Báo cáo tình hình tài chính, dạng a'),
    ('b01b-dnn', 'Báo cáo tình hình tài chính, dạng b'),
    ('b01-dnnklt', 'Báo cáo tình hình tài chính, không hoạt động liên tục'),
    ('b02-dnn', 'Báo cáo kết quả hoạt động kinh doanh'),
    ('b03-dnn-direct', 'Báo cáo lưu chuyển tiền tệ, trực tiếp'),
    ('b03-dnn-indirect', 'Báo cáo lưu chuyển tiền tệ, gián tiếp'),
    ('b01-dnsn', 'Báo cáo tình hình tài chính, doanh nghiệp siêu nhỏ'),
    ('b02-dnsn', 'Báo cáo kết quả hoạt động kinh doanh, doanh nghiệp siêu nhỏ'),
]:
    print(table(name, title))
