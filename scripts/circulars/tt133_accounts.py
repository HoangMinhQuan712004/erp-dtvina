"""Appendix 1 of Thong tu 133/2016/TT-BTC (list of accounts) -> tests/fixtures/circulars/tt133/accounts.json.

usage: python3 -I tt133_accounts.py <full.txt> <out.json>
"""
import re
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt133_common import SOURCE_DOCS, die, read_lines, strip_headers, write_json

lines = read_lines(sys.argv[1])
start = next(i for i, l in enumerate(lines) if l.strip() == 'PHỤ LỤC 1')
end = next(i for i, l in enumerate(lines) if i > start and l.strip() == 'PHỤ LỤC 2')
body = strip_headers(lines[start:end])

LEVEL1 = re.compile(r'^\s*(\d{2})\s+(\d{3})\s{2,}(.+?)\s*$')
LOWER = re.compile(r'^\s+(\d{4,5})\s{2,}(.+?)\s*$')
GROUP = re.compile(r'^\s*(LOẠI TÀI KHOẢN .+|TÀI KHOẢN XÁC ĐỊNH KẾT QUẢ KINH)\s*$')
SKIP = re.compile(r'^\s*(Số\s+SỐ HIỆU TK|TÊN TÀI KHOẢN|TT\s+Cấp 1 Cấp 2|1\s+2\s+3\s+4|PHỤ LỤC 1|DANH MỤC HỆ THỐNG|CHO DOANH NGHIỆP NHỎ|\(Ban hành kèm|của Bộ Tài chính\))')

accounts = []
groups = []
current = None
pending_group = None
last = None
for raw in body:
    if not raw.strip() or SKIP.match(raw):
        continue
    g = GROUP.match(raw)
    if g:
        pending_group = (pending_group + ' ' if pending_group and not pending_group.endswith('DOANH') is False else '') + g.group(1)
        continue
    m1 = LEVEL1.match(raw)
    m2 = LOWER.match(raw)
    if m1:
        if pending_group is not None:
            groups.append({'title': pending_group, 'accounts': []})
            pending_group = None
        number = m1.group(2)
        accounts.append({'seq': int(m1.group(1)), 'number': number, 'name': m1.group(3), 'level': 1, 'parent': None})
        groups[-1]['accounts'].append(number)
        last = accounts[-1]
    elif m2:
        number = m2.group(1)
        level = len(number) - 2  # 4 digits is level 2, 5 digits is level 3
        parent = number[:-1]
        accounts.append({'number': number, 'name': m2.group(2), 'level': level, 'parent': parent})
        last = accounts[-1]
    elif pending_group is not None and raw.strip().isupper():
        pending_group += ' ' + raw.strip()
    else:
        die('unparsed line: %r' % raw)

by_number = {a['number'] for a in accounts}
for a in accounts:
    if a['parent'] is not None and a['parent'] not in by_number:
        die('parent missing: %s' % a['number'])
if len(by_number) != len(accounts):
    die('duplicate account number')

docs = [dict(SOURCE_DOCS[0], pages='Công báo số 1103 + 1104, trang 78 đến 83 (Phụ lục 1)')]
write_json(sys.argv[2], {
    'source': {'documents': docs, 'verifiedAgainst': None, 'amendments': 'Thông tư 46/2025/TT-BTC (có hiệu lực 01/7/2025) chỉ sửa Điều 10; không sửa Phụ lục 1.'},
    'groups': groups,
    'accounts': accounts,
})
print(len(accounts), 'accounts;', sum(1 for a in accounts if a['level'] == 1), 'level 1')
