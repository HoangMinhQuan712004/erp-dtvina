"""Adds `howTo` (the guidance of Dieu 81, 82 and 83 of Thong tu 133/2016/TT-BTC for each indicator) to the form files.

usage: python3 -I tt133_howto.py <full.txt> <dir with the form JSON files>
Every indicator is found by the heading "- <name> (Mã số N)" (or "+ ..."), its text runs to the next such heading.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt133_common import PAGE_HEADER, die, read_lines, write_json

lines = read_lines(sys.argv[1])
out_dir = sys.argv[2]


def find(prefix, start=0):
    for i in range(start, len(lines)):
        if lines[i].strip().startswith(prefix):
            return i
    die('not found: ' + prefix)


# Section boundaries inside Dieu 81, 82, 83 (by the headings of the text).
d81 = find('Điều 81. Hướng dẫn lập')
s_b01a = find('2.2.1. Đối với doanh nghiệp đáp ứng', d81)
s_b01b = find('2.2.2. Đối với doanh nghiệp đáp ứng', d81)
s_klt = find('2.2.3. Đối với doanh nghiệp không đáp ứng', d81)
s_b02 = find('2.3. Hướng dẫn lập và trình bày Báo cáo kết quả', d81)
s_b03 = find('2.4. Hướng dẫn lập và trình bày Báo cáo lưu chuyển', d81)
s_direct = find('2.4.4.1.1.', s_b03)
s_indirect = find('2.4.4.1.2.', s_direct)
s_shared = find('2.4.4.2. Lập báo cáo các chỉ tiêu luồng tiền từ hoạt động đầu tư', s_b03)
s_b09 = find('2.5. Phương pháp lập và trình bày Thuyết minh', d81)
d82 = find('Điều 82. Nội dung và phương pháp lập báo cáo', s_b09)
s_dnsn_b02 = next(i for i in range(d82, len(lines)) if 'Mẫu số B02 - DNSN' in lines[i])
s_dnsn_b09 = next(i for i in range(s_dnsn_b02, len(lines)) if 'Mẫu số B09 - DNSN' in lines[i])
d83 = find('Điều 83. Nội dung và phương pháp lập Bảng', d82)
p1 = find('PHỤ LỤC 1', d83)

SECTIONS = {
    'b01a-dnn': (s_b01a, s_b01b),
    'b01b-dnn': (s_b01b, s_klt),
    'b01-dnnklt': (s_klt, s_b02),
    'b02-dnn': (s_b02, s_b03),
    'b03-dnn-direct': [(s_direct, s_indirect), (s_shared, s_b09)],
    'b03-dnn-indirect': [(s_indirect, s_b09)],
    'b01-dnsn': (d82, s_dnsn_b02),
    'b02-dnsn': (s_dnsn_b02, s_dnsn_b09),
}

HEAD = re.compile(r'^([-+]|[a-zđ]\)|\d+\.\d+\.)\s+(.*?)\s*\(Mã số\s+(\d+)\)\s*:?\s*$')
BULLET = re.compile(r'^([-+]|[a-zđ]\)|\d+\.\d+\.)\s')
STOP = re.compile(r'^(\d+\.\s+(Nội dung|Phương pháp|Cơ sở|Mục đích)|\d+(\.\d+){1,}\.\s|Điều \d+\.|[IVX]+\.\s)')
BALANCE_TABLE = re.compile(r'Chỉ tiêu “Tổng cộng Tài sản\s+Chỉ tiêu “Tổng cộng Nguồn vốn = Mã số (\d+)”\s+Mã số (\d+)”')
CODE_TAIL = re.compile(r'\(Mã số\s+(\d+)\)\s*:?\s*$')


def sections_of(a, b):
    body = []
    for l in lines[a:b]:
        if PAGE_HEADER.match(l):
            continue
        cut = re.search(r'\.\+\s', l)  # "Mã số 150 = ... .+ Thuế ... (Mã số 151)": two lines glued by the print
        if cut:
            body.extend([l[:cut.start() + 1], l[cut.start() + 1:].strip()])
        else:
            body.append(l)
    heads = []  # (index in body, name, code, lines consumed)
    i = 0
    while i < len(body):
        t = body[i].strip()
        found = None
        if BULLET.match(t):
            for take in (1, 2, 3):
                joined = ' '.join(x.strip() for x in body[i:i + take])
                m = HEAD.match(joined)
                if m and (take == 1 or not any(BULLET.match(x.strip()) for x in body[i + 1:i + take])):
                    found = (m.group(2), m.group(3), take)
                    break
        if found:
            heads.append((i, found[0], found[1], found[2]))
            i += found[2]
        else:
            i += 1
    result = {}
    for n, (idx, name, code, take) in enumerate(heads):
        end = heads[n + 1][0] if n + 1 < len(heads) else len(body)
        text = []
        for x in body[idx + take:end]:
            if x.strip() and STOP.match(x.strip()) and not HEAD.match(x.strip()):
                break  # the next numbered part of the article: not this indicator's text
            if x.strip():
                text.append(x.strip())
        paragraphs = []
        for x in text:
            if paragraphs and not re.search(r'[.;:]$', paragraphs[-1]) and not re.match(r'^[-+] |^[a-zđ]\) |^\d+\. ', x):
                paragraphs[-1] += ' ' + x
            else:
                paragraphs.append(x)
        joined = '\n'.join(paragraphs)
        # The print sets the two equal totals as a two-cell table; the lines interleave, so the cells are put back together here.
        joined = BALANCE_TABLE.sub(lambda m: 'Chỉ tiêu “Tổng cộng Tài sản = Mã số %s” | Chỉ tiêu “Tổng cộng Nguồn vốn = Mã số %s”' % (m.group(1), m.group(2)), joined)
        result.setdefault(code, []).append({'name': name, 'text': joined})
    return result


report = {}
for fname, spans in SECTIONS.items():
    spans = spans if isinstance(spans, list) else [spans]
    path = os.path.join(out_dir, fname + '.json')
    data = json.load(open(path, encoding='utf-8'))
    found = {}
    for a, b in spans:
        for code, items in sections_of(a, b).items():
            found.setdefault(code, []).extend(items)
    missing = []
    for row in data['rows']:
        code = row['code']
        if code is None:
            continue
        hit = found.get(code)
        if hit:
            row['howTo'] = hit[0]['text']
            if len(hit) > 1:
                report.setdefault(fname, {})['duplicate:' + code] = len(hit)
        elif fname == 'b01-dnnklt':
            # 2.2.3 says the other indicators are presented as in B01a-DNN
            row['howTo'] = None
            row['howToSameAs'] = 'B01a-DNN'
        else:
            missing.append(code)
    extra = sorted(set(found) - {r['code'] for r in data['rows'] if r['code']})
    data['howToSection'] = {
        'article': 'Điều 82' if fname.endswith('dnsn') else 'Điều 81',
        'lines': [[a + 1, b] for a, b in spans],
        'codesWithoutGuidance': missing,
        'guidanceForCodesNotPrintedInTheForm': {c: found[c][0]['name'] for c in extra},
    }
    write_json(path, data)
    report[fname] = dict(report.get(fname, {}), missing=missing, extra=extra)
for k, v in report.items():
    print(k, v)
