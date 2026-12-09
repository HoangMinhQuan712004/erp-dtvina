"""Builds the fixtures of the two long notes forms of Thong tu 99/2025/TT-BTC, Phu luc IV muc 1: B09-DN (muc 5) and B09-DNKLT (muc 6).

usage: python3 -I tt99_b09.py <cb8.txt> <cb9.txt> <cb10.txt> <dir to write>
  cb8.txt, cb9.txt, cb10.txt: Cong bao 1577+1578, 1579+1580, 1581+1582 run through `pdftotext -layout`.

Same shape as the B09 files of Thong tu 133 (`tests/fixtures/circulars/tt133/b09-dnn.json`, see tt133.md 2.1): `lines` (the printed lines of the Cong bao text
layer, kept as the reference), `rows` (the logical layout: one row per printed item), `tables` (every table with its columns), `layout`, `guide`.
Row keys: order, type, level, number, code (always null), note (always null), name, table, values, lineOrders, and for table rows `bold`.
type: section (I., II. ...), part (a free-text part the accountant writes: its label), tableTitle, tableGroup (a bold row inside a table), tableRow,
tableTotal ("Cộng"), text (printed text that is not a part to fill).
`tables[]`: id, title, titleRow, firstColumn, columns (the leaf column heads, left to right, after the first column), columnGroups
([{label, columns: [indexes into `columns`]}]; indexes because heads repeat, e.g. "Giá gốc" under "Cuối năm" and under "Đầu năm"), columnLetters, bordered
(a grid with empty cells: its rows have `values` null), repeatedHead (the printed head lines that the print repeats at a page break: not rows).
How the tables were read: the head lines of the text layer are cut and repeated at page breaks (the Cong bao breaks pages elsewhere than the signed scan),
so the column heads are written below from the page images of the signed scan (file pages 615 to 648 for B09-DN, 649 to 678 for B09-DNKLT);
`MANUAL` gives, for each table, the line orders of its title, its head lines (dropped) and its body (grouped into rows by the markers - + a) and the
rule that a line that starts with a lower-case letter or a bracket continues the row above).
Safe to run again: the files are written whole.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt99_common import PAGE_HEADER, cb_doc, paragraphs, pdf_doc, read_lines, write_json

ISSUED = '(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)'
RULE = 'bản chính thức (PDF ký số của Bộ Tài chính) thắng bản gõ lại và lớp chữ của Công báo; hai nguồn lệch nhau thì theo ảnh trang'
SIGN = {
    'dateLine': 'Phê duyệt, ngày... tháng... năm...',
    'signers': [
        {'title': 'NGƯỜI LẬP', 'hint': '(Ký, họ tên)'},
        {'title': 'KẾ TOÁN TRƯỞNG', 'hint': '(Ký, họ tên)'},
        {'title': 'NGƯỜI ĐẠI DIỆN THEO PHÁP LUẬT', 'hint': '(Ký, họ tên, đóng dấu)'},
    ],
}
MARK = re.compile(r'^([IVX]+\. |\d+(\.\d+)*\. |[a-zđ]\) |[-+*] |\(\d\)|\(\*+\)|Cộng)')
CONT_IN_TABLE = re.compile(r'^([a-zàáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ(]|\d+%|\d+ )')
DOTS = '.....'
# The bold group rows of the tables (read from the page images).
GROUP_NAMES = {'Nguyên giá', 'Giá trị hao mòn lũy kế', 'Giá trị còn lại', 'Tổn thất do suy giảm giá trị', 'Tài sản', 'Nợ phải trả'}

FIRST = 'Chỉ tiêu'
KM = 'Khoản mục'
CN, DN_ = 'Cuối năm', 'Đầu năm'
NN, NT = 'Năm nay', 'Năm trước'
G3 = ['Giá gốc', 'Giá trị hợp lý', 'Giá trị dự phòng'] * 2
G_CN = [{'label': CN, 'columns': [0, 1, 2]}, {'label': DN_, 'columns': [3, 4, 5]}]
RECOV = ['Giá gốc', 'Giá trị có thể thu hồi', 'Giá trị dự phòng'] * 2
RECOV2 = ['Giá gốc', 'Giá trị có thể thu hồi'] * 2
G_CN2 = [{'label': CN, 'columns': [0, 1]}, {'label': DN_, 'columns': [2, 3]}]
BOOK = ['Giá trị ghi sổ', 'Giá trị dự phòng'] * 2
TWO = [CN, DN_]
YEAR = [NN, NT]
FIXED_HEAD = ['Nhà cửa, vật kiến trúc', 'Máy móc, thiết bị', 'Phương tiện vận tải, truyền dẫn', 'Cây lâu năm cho sản phẩm định kỳ', '....', 'Tổng cộng']
INTANG_HEAD = ['Quyền sử dụng đất', 'Quyền tác giả', 'Quyền sở hữu công nghiệp', 'Phần mềm', '...', 'Tổng cộng']
LEASE_HEAD = ['Nhà cửa, vật kiến trúc', 'Máy móc, thiết bị', 'Phương tiện vận tải, truyền dẫn', '...', 'Tổng cộng']
EQUITY_HEAD = ['Vốn góp của chủ sở hữu', 'Thặng dư vốn', 'Quyền chọn chuyển đổi trái phiếu', 'Vốn khác của chủ sở hữu', 'Chênh lệch đánh giá lại tài sản',
               'Chênh lệch tỷ giá hối đoái', 'LNST chưa phân phối và các quỹ', 'Các khoản mục khác ...', 'Cộng']
LOAN_HEAD = [CN, 'Tăng', 'Giảm', DN_]
LEASE_TERM = ['Tổng khoản thanh toán tiền thuê tài chính', 'Trả tiền lãi thuê', 'Trả nợ gốc'] * 2
TAX_HEAD = [DN_, 'Số phải nộp trong năm', 'Số đã thực nộp trong năm', CN]
PROV_HEAD = [DN_, 'Số dự phòng tăng trong năm', 'Số dự phòng giảm trong năm', CN]
BAD_DEBT = ['Giá trị gốc nợ', 'Giá trị có thể thu hồi', 'Đối tượng nợ'] * 2
OVERDUE = ['Gốc', 'Lãi', 'Gốc', 'Lãi']


def T(id_, title, head, body, first, columns, groups=None, bordered=False, bold=(), letters=None):
    return {'id': id_, 'titleOrders': title, 'head': head, 'body': body, 'first': first, 'columns': columns, 'groups': groups,
            'bordered': bordered, 'bold': set(bold), 'letters': letters}


def R(a, b):
    return list(range(a, b + 1))


MANUAL = {
    'b09-dn': [
        T('V.1', [106], R(107, 109), R(110, 114), 'Các khoản tiền và tương đương tiền doanh nghiệp đang nắm giữ nhưng không bị hạn chế sử dụng', TWO),
        T('V.2.a', [121], R(122, 127), R(128, 137), FIRST, G3, G_CN),
        T('V.2.b', [142], R(143, 148) + R(150, 155), [149] + R(156, 177), FIRST, RECOV, G_CN),
        T('V.2.c', [182, 183], R(184, 189), R(190, 204), FIRST, RECOV, G_CN),
        T('V.3', [213], R(214, 216) + R(220, 222), R(217, 219) + R(223, 237), FIRST, BOOK, G_CN2),
        T('V.4', [240], R(241, 243) + R(253, 255), R(244, 252) + R(256, 260), FIRST, BOOK, G_CN2),
        T('V.5', [280], R(281, 283) + R(286, 288), R(284, 285) + R(289, 291), FIRST, ['Số lượng', 'Giá trị'] * 2, G_CN2),
        T('V.6', [297], R(298, 301), R(302, 320), FIRST, BAD_DEBT, [{'label': CN, 'columns': [0, 1, 2]}, {'label': DN_, 'columns': [3, 4, 5]}]),
        T('V.7', [324], R(325, 328), R(329, 336), FIRST, ['Giá gốc', 'Dự phòng'] * 2, G_CN2),
        T('V.8', [345], R(346, 348) + R(355, 357), R(349, 354) + R(358, 365), FIRST, RECOV2, G_CN2),
        T('V.9', [366], R(367, 375) + R(388, 396), R(376, 387) + R(397, 406), KM, FIXED_HEAD, None, True),
        T('V.10', [418], R(419, 423) + R(426, 430), R(424, 425) + R(431, 447), KM, INTANG_HEAD, None, True),
        T('V.11', [456], R(457, 461), R(462, 480), KM, LEASE_HEAD, None, True),
        T('V.12.1', [487, 488], R(489, 491), R(492, 506), FIRST, RECOV2, G_CN2, True,
          bold=['1. Súc vật nuôi lấy sản phẩm một lần', '2. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần', '3. Súc vật cho sản phẩm định kỳ chưa đạt đến giai đoạn trưởng thành']),
        T('V.12.2', [523], [524], R(525, 540), KM, ['Nhóm 1', 'Nhóm 2', '....', '....', 'Tổng cộng'], None, True),
        T('V.13', [543], R(544, 546) + R(572, 574), R(547, 571) + R(575, 582), KM, ['Số đầu năm', 'Tăng trong năm', 'Giảm trong năm', 'Số cuối năm'], None, True,
          bold=['a) Bất động sản đầu tư cho thuê', 'b) Bất động sản đầu tư nắm giữ chờ tăng giá']),
        T('V.14', [590], R(591, 593), R(594, 596), KM, TWO),
        T('V.15', [597], R(598, 600), R(601, 603), KM, TWO),
        T('V.16', [604], R(605, 607), R(608, 615), KM, LOAN_HEAD, [{'label': 'Trong năm', 'columns': [1, 2]}]),
        T('V.16.d', [616, 617], R(618, 627), R(628, 638), 'Thời hạn', LEASE_TERM, [{'label': NN, 'columns': [0, 1, 2]}, {'label': NT, 'columns': [3, 4, 5]}]),
        T('V.16.đ', [639, 640, 641], R(642, 644), R(645, 648), KM, OVERDUE, [{'label': CN, 'columns': [0, 1]}, {'label': DN_, 'columns': [2, 3]}]),
        T('V.16.e', [649, 650], R(651, 653), R(654, 657), KM, OVERDUE, [{'label': CN, 'columns': [0, 1]}, {'label': DN_, 'columns': [2, 3]}]),
        T('V.17', [658], [659, 669], R(660, 668) + R(670, 678), KM, TWO),
        T('V.18', [679], [680], [681], KM, TWO),
        T('V.19', [686], R(687, 689), R(690, 697), KM, TAX_HEAD),
        T('V.20', [704], [705], R(706, 708), KM, TWO),
        T('V.21', [709], [710, 722], R(711, 721) + R(723, 726), KM, TWO),
        T('V.22', [727], [728], R(729, 734), KM, TWO),
        T('V.23.1', [736], [737], R(738, 747), KM, TWO),
        T('V.25', [799], R(800, 804), R(805, 810), KM, PROV_HEAD),
        T('V.26.a', [817], [818], R(819, 828), KM, TWO, bold=['Tài sản thuế thu nhập hoãn lại']),
        T('V.26.b', [829], [830], R(831, 835), KM, TWO),
        T('V.27.a', [837], R(838, 850), R(851, 876), KM, EQUITY_HEAD, [{'label': 'Các khoản mục thuộc vốn chủ sở hữu', 'columns': R(0, 7)}], True,
          bold=['Số dư đầu năm trước', 'Số dư đầu năm nay', 'Số dư cuối năm'], letters=['A', '1', '2', '3', '4', '5', '6', '7', '8']),
        T('V.27.b', [877], [878], R(879, 881), KM, TWO),
        T('V.27.c', [882], [883], R(884, 889), KM, YEAR),
        T('V.27.d', [890], [891], R(892, 909), KM, TWO),
        T('V.28', [930], [931], R(932, 934), KM, YEAR),
        T('V.29', [935], [936], R(937, 942), KM, YEAR),
        T('V.30', [943], [944], R(945, 950), KM, TWO),
        T('V.31', R(994, 999), R(1000, 1002), R(1003, 1016), 'Khoản mục (Tùy thuộc vào nội dung khoản mục để thuyết minh cho phù hợp với thực tế của doanh nghiệp)', YEAR),
        T('VII.1', [1025], [1026], R(1027, 1046), KM, YEAR),
        T('VII.2', [1052], [1053], R(1054, 1057), KM, YEAR),
        T('VII.3', [1058], [1059], R(1060, 1077), KM, YEAR),
        T('VII.4', [1078], [1079], R(1080, 1083), KM, YEAR, bold=['Lãi/lỗ của hoạt động bán, thanh lý BĐSĐT']),
        T('VII.5', [1084], [1085], R(1086, 1094), KM, YEAR),
        T('VII.6', [1095], [1096, 1101], R(1097, 1100) + R(1102, 1109), KM, YEAR),
        T('VII.7', [1110], [1111], R(1112, 1120), KM, YEAR),
        T('VII.8', [1121], [1122, 1127], R(1123, 1126) + R(1128, 1130), KM, YEAR),
        T('VII.9', [1131], [1132], R(1133, 1152), KM, YEAR),
        T('VII.10', [1153], [1154, 1157], R(1155, 1156) + R(1158, 1161), KM, YEAR),
        T('VII.11', [1176], [1177, 1184], R(1178, 1183) + R(1185, 1190), KM, YEAR),
        T('VII.11.hl', [], R(1193, 1195), R(1196, 1213), '(**) Chi phí thuế thu nhập doanh nghiệp hoãn lại', YEAR),
        T('VIII.2', [1220, 1221], [1222], R(1223, 1228), KM, YEAR),
    ],
}


def lines_of(path, start_pat, end_pat):
    """The printed lines of a form out of the `pdftotext -layout` text: cells split where the print leaves 3 or more spaces."""
    out, on = [], False
    for raw in read_lines(path):
        if PAGE_HEADER.match(raw) or not raw.strip():
            continue
        t = raw.strip()
        if not on:
            if re.search(start_pat, t):
                on = True
            else:
                continue
        if re.search(end_pat, t):
            break
        if re.match(r'^\d+$', t):
            continue
        out.append({'indent': len(raw) - len(raw.lstrip()), 'cells': re.split(r'\s{3,}', t)})
    return [{'order': n, 'indent': o['indent'], 'cells': o['cells']} for n, o in enumerate(out, 1)]


def number_of(name):
    m = re.match(r'^([IVX]+\.|\d+(?:\.\d+)*\.|[a-zđ]\)|[-+*])\s', name or '')
    return m.group(1) if m else None


def build(form, lines):
    by = {ln['order']: ln for ln in lines}
    tables = MANUAL[form]
    owner = {}
    for t in tables:
        for o in t['titleOrders'] + t['head'] + t['body']:
            assert o in by, (t['id'], o)
            assert o not in owner, (t['id'], o, owner[o]['id'])
            owner[o] = t
    rows, tdefs = [], []
    done_tables = set()
    pending = None  # open text item: {'orders', 'cells'}

    def flush():
        nonlocal pending
        if not pending:
            return
        cells = pending['cells']
        name = ' '.join(cells) if len(cells) > 1 else cells[0]
        pending_row(pending['orders'], name)
        pending = None

    def pending_row(orders, name):
        if re.match(r'^[IVX]+\. ', name):
            typ, level = 'section', 1
        elif name.startswith('Đơn vị tính'):
            typ, level = 'text', 2
        elif re.match(r'^(\d+(\.\d+)*\. |[a-zđ]\) |[-+*] )', name):
            num = number_of(name)
            typ = 'part'
            level = 2 if re.match(r'^\d+\. ', name) else 3 if re.match(r'^(\d+\.\d+\. |[a-zđ]\) )', name) else 4
        elif re.match(r'^\(\d\)|^\(\*+\)', name):
            typ, level = 'part', 3
        else:
            typ, level = 'text', 3
        rows.append({'type': typ, 'level': level, 'number': number_of(name), 'code': None, 'note': None, 'name': name, 'table': None, 'values': None,
                     'lineOrders': orders})

    def emit_table(t):
        titles = [by[o] for o in t['titleOrders']]
        title = ' '.join(c for ln in titles for c in ln['cells']) if titles else t['first']
        rows.append({'type': 'tableTitle', 'level': 3, 'number': number_of(title), 'code': None, 'note': None, 'name': title, 'table': t['id'], 'values': None,
                     'lineOrders': list(t['titleOrders'])})
        tdefs.append({'id': t['id'], 'title': title, 'titleRow': len(rows), 'firstColumn': t['first'], 'columns': t['columns'], 'columnGroups': t['groups'],
                      'columnLetters': t['letters'], 'bordered': t['bordered'], 'repeatedHead': len(t['head']) and [o for o in t['head']] and None})
        ncols = len(t['columns'])
        group = None
        for o in t['body']:
            ln = by[o]
            cells = list(ln['cells'])
            first = cells[0]
            vals_only = len(cells) != ncols + 1 and all(re.fullmatch(r'\.{3,}|\(\.\.\.\)', c) for c in cells)
            if vals_only and group is not None:
                group['valueLines'].append(cells)
                group['orders'].append(o)
                continue
            starts = (not group) or bool(MARK.match(first)) or not (CONT_IN_TABLE.match(first))
            if starts:
                group = {'orders': [o], 'name': [first], 'valueLines': [cells[1:]] if len(cells) > 1 else []}
                if first in ('...',) and len(cells) == ncols + 1:
                    group['name'] = ['...']
                if group['name'][0] != first:
                    pass
                t.setdefault('_groups', []).append(group)
            else:
                group['orders'].append(o)
                group['name'].append(first)
                if len(cells) > 1:
                    group['valueLines'].append(cells[1:])
        for g in t.get('_groups', []):
            name = ' '.join(g['name'])
            vls = g['valueLines']
            typ = 'tableTotal' if name == 'Cộng' else 'tableGroup' if (name in GROUP_NAMES or name in t['bold']) else 'tableRow'
            row = {'type': typ, 'level': 4, 'number': number_of(name), 'code': None, 'note': None, 'name': name, 'table': t['id'],
                   'values': None if t['bordered'] and not vls else (vls[0] if vls else None), 'lineOrders': g['orders'], 'bold': typ in ('tableGroup', 'tableTotal')}
            if len(vls) > 1:
                row['valueLines'] = vls
            rows.append(row)
        t['_groups'] = []

    for ln in lines:
        o = ln['order']
        t = owner.get(o)
        if t is not None:
            flush()
            if o in t['titleOrders']:
                if o == t['titleOrders'][0] and t['id'] not in done_tables:
                    emit_table(t)
                    done_tables.add(t['id'])
            elif t['id'] not in done_tables and o == t['head'][0] and not t['titleOrders']:
                emit_table(t)
                done_tables.add(t['id'])
            continue
        text = ln['cells'][0] if len(ln['cells']) == 1 else ' '.join(ln['cells'])
        if pending and ln['indent'] == 0 and not MARK.match(text):
            pending['orders'].append(o)
            pending['cells'] = [pending['cells'][0] + ' ' + text]
        else:
            flush()
            pending = {'orders': [o], 'cells': [text]}
    flush()
    for i, r in enumerate(rows, 1):
        r['order'] = i
    covered = {o for r in rows for o in r['lineOrders']} | {o for t in tables for o in t['head']}
    missing = [o for o in by if o not in covered]
    assert not missing, missing[:20]
    ordered = []
    for r in rows:
        keys = ['order', 'type', 'level', 'number', 'code', 'note', 'name', 'table', 'values', 'lineOrders'] + (['bold'] if 'bold' in r else []) + (['valueLines'] if 'valueLines' in r else [])
        ordered.append({k: r[k] for k in keys})
    for td in tdefs:
        td['repeatedHead'] = None
    return ordered, tdefs


def layout(heading):
    return {
        'beforeSection': [],
        'sectionHeading': heading,
        'headerLeft': ['Đơn vị báo cáo: ........', 'Địa chỉ: ........'],
        'periodLine': 'Năm ....(1)',
        'subtitleLine': None,
        'unitLine': None,
        'columnNumbers': None,
        'signature': SIGN,
        'notesLabel': None,
    }


def main():
    cb8, cb9, cb10, out = sys.argv[1:5]
    os.makedirs(out, exist_ok=True)
    form = 'b09-dn'
    lines = lines_of(cb8, r'^I\. Đặc điểm hoạt động', r'^Phê duyệt, ngày')
    rows, tables = build(form, lines)
    e = read_lines(cb10)[1091:]
    guide = paragraphs(e)
    doc = {
        'form': 'B09-DN',
        'formLine': 'Mẫu số B 09 – DN',
        'issuedLine': ISSUED,
        'heading': 'Bản thuyết minh Báo cáo tài chính năm của doanh nghiệp đáp ứng giả định hoạt động liên tục',
        'title': 'BẢN THUYẾT MINH BÁO CÁO TÀI CHÍNH',
        'dateLine': 'Năm ....(1)',
        'subtitle': None,
        'source': {
            'documents': [pdf_doc('trang tệp PDF 615 đến 648 (Phụ lục IV, mục 1, mục 5 của phụ lục: trang 14 đến 47)'),
                          cb_doc('1577', 'trang 52 đến 96 của Công báo (mục 5 của Phụ lục IV mục 1)'),
                          cb_doc('1581', 'hướng dẫn lập, Phụ lục IV mục 2, phần E (trang 35 đến 51 của Công báo)')],
            'verifiedAgainst': {
                'date': '2026-12-10',
                'pages': 'trang tệp PDF 615 đến 648 của bản ký số, xem từng trang ảnh (pdftoppm 75 đến 130 dpi)',
                'what': 'Tiêu đề cột của mọi bảng, nhóm cột, chữ cái cột của bảng vốn chủ sở hữu, dòng đậm và các bảng có lưới đã đọc bằng mắt từ ảnh trang; tên dòng, thứ tự dòng lấy từ lớp chữ Công báo rồi soát với ảnh.',
                'limits': 'Chính tả (luỹ/lũy, quí/quý, hoá/hóa) không phân biệt được ở 75 dpi và không có OCR: lớp chữ Công báo giữ nguyên. Ô giá trị trong ô V.2.c in hai dòng chấm, giữ ở valueLines. Công báo ngắt trang khác bản scan nên các dòng tiêu đề lặp ở chỗ ngắt trang đã bỏ.',
                'rule': RULE,
            },
        },
        'note': 'Mỗi phần tử của `lines` là một dòng in của lớp chữ Công báo, theo thứ tự; `cells` tách ở chỗ bản in cách từ 3 khoảng trắng trở lên (cột của bảng). `rows` và `tables` là cách bố trí lô-gic (xem đầu tệp tt99_b09.py).',
        'lines': lines,
        'rows': rows,
        'tables': tables,
        'layout': layout('5. Bản thuyết minh Báo cáo tài chính năm của doanh nghiệp đáp ứng giả định hoạt động liên tục'),
        'signatureBlock': SIGN,
        'guide': {'article': 'Phụ lục IV mục 2, phần E (Công báo 1581+1582, trang 35 đến 51)', 'paragraphs': guide},
    }
    write_json(os.path.join(out, 'b09-dn.json'), doc)
    print('b09-dn', len(lines), 'lines', len(rows), 'rows', len(tables), 'tables', len(guide), 'guide paragraphs')


if __name__ == '__main__':
    main()
