"""Builds the fixtures of the short forms of Thong tu 99/2025/TT-BTC, Phu luc IV muc 1, that are not in the first batch:
B01-DNKLT, and the interim reports B01a, B02a, B03a (direct, indirect), B01b, B02b, B03b and the selected notes B09a.

usage: python3 -I tt99_forms.py <cb9.txt> <cb10.txt> <dir to write the fixtures>
  cb9.txt, cb10.txt: Cong bao 1579+1580 and 1581+1582 run through `pdftotext -layout` (only for the guidance paragraphs that are quoted).

Every row and label below was typed from the Cong bao text layer and then read against the page image of the signed scan
(2026-12-10); where the image differs from the text layer the image is what is written (see `source.verifiedAgainst.corrections` in each file).
Safe to run again: the files are written whole.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt99_common import cb_doc, paragraphs, pdf_doc, read_lines, spelling_review, write_json

ISSUED = '(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)'
SIGN = {
    'approvalLine': 'Phê duyệt, ngày... tháng... năm...',
    'titles': ['NGƯỜI LẬP', 'KẾ TOÁN TRƯỞNG', 'NGƯỜI ĐẠI DIỆN THEO PHÁP LUẬT'],
    'hints': ['(Ký, họ tên)', '(Ký, họ tên)', '(Ký, họ tên, đóng dấu)'],
}
HEAD_LEFT = ['Đơn vị báo cáo: ........', 'Địa chỉ: ........']
RULE = 'bản chính thức (PDF ký số của Bộ Tài chính) thắng bản gõ lại và lớp chữ của Công báo; hai nguồn lệch nhau thì theo ảnh trang'
DOTS_NOTE = 'Số dấu chấm của các dòng chấm (Đơn vị báo cáo, Địa chỉ, Tại ngày..., Đơn vị tính...) không chép đúng số lượng: độ dài không thuộc mẫu.'


def row(order, code, name, page, bold=False, italic=False, negative=False, placeholder=False, **extra):
    out = {'order': order, 'code': code, 'name': name, 'note': None, 'pdfPage': page, 'bold': bold, 'italic': italic, 'negative': negative}
    if placeholder:
        out['placeholder'] = True  # a printed "... (*)" row: stands for the indicators that are not printed in the sample
    out.update(extra)
    out.setdefault('howTo', None)
    out.setdefault('howToPdfPages', None)
    return out


def number(rows):
    for i, r in enumerate(rows, 1):
        r['order'] = i
    return rows


def parse_rows(spec):
    """spec lines: `#page N` | `code|name|flags` (flags: B bold, I italic, N negative, P placeholder)."""
    rows, page = [], None
    for line in spec.strip().split('\n'):
        if line.startswith('#page'):
            page = int(line.split()[1])
            continue
        code, name, *flags = line.split('|')
        fl = ''.join(flags)
        rows.append(row(0, code or None, name.replace('\\n', '\n'), page, 'B' in fl, 'I' in fl, 'N' in fl, 'P' in fl))
    return number(rows)


def layout(section, period, subtitle, unit, numbers, before=None):
    return {
        'beforeSection': before or [],
        'sectionHeading': section,
        'headerLeft': HEAD_LEFT,
        'periodLine': period,
        'subtitleLine': subtitle,
        'unitLine': unit,
        'columnNumbers': numbers,
        'signature': {
            'dateLine': SIGN['approvalLine'],
            'signers': [{'title': t, 'hint': h} for t, h in zip(SIGN['titles'], SIGN['hints'])],
        },
        'notesLabel': None,
    }


def source(docs, by_eye, text_only, corrections):
    return {
        'documents': docs,
        'verifiedAgainst': {
            'byEye': by_eye,
            'detail': 'soát ngày 2026-12-10',
            'textLayerOnly': text_only,
            'corrections': corrections,
            'rule': RULE,
            'notes': [DOTS_NOTE],
        },
    }


def statement(form, form_line, heading, title, date_line, subtitle, columns, groups, rows, docs, by_eye, text_only, corrections, lay, notes=None, extra=None):
    out = {
        'form': form,
        'formLine': form_line,
        'issuedLine': ISSUED,
        'heading': heading,
        'title': title,
        'dateLine': date_line,
        'subtitle': subtitle,
        'source': source(docs, by_eye, text_only, corrections),
        'columns': columns,
        'columnGroups': groups,
        'notes': notes or [],
        'rows': rows,
        'signatureBlock': dict(SIGN),
        'indexRow': lay['columnNumbers'],
        'layout': lay,
    }
    if extra:
        out.update(extra)
    return out


# ---------------------------------------------------------------- B01-DNKLT
KLT_ROWS = """
#page 607
100|A - TÀI SẢN|B
110|I. Tiền và các khoản tương đương tiền|B
111|1. Tiền
112|2. Các khoản tương đương tiền
120|II. Đầu tư tài chính|B
121|1. Chứng khoán kinh doanh
122|2. Đầu tư nắm giữ đến ngày đáo hạn
123|3. Đầu tư vào công ty con
124|4. Đầu tư vào công ty liên doanh, liên kết
125|5. Đầu tư góp vốn vào đơn vị khác
130|III. Các khoản phải thu|B
131|1. Phải thu của khách hàng
132|2. Trả trước cho người bán
133|3. Vốn kinh doanh ở đơn vị trực thuộc
134|4. Phải thu nội bộ
135|5. Phải thu theo tiến độ hợp đồng xây dựng
136|6. Phải thu khác
137|7. Tài sản thiếu chờ xử lý
140|IV. Hàng tồn kho|B
150|V. Tài sản cố định|B
151|1. Tài sản cố định hữu hình
152|2. Tài sản cố định thuê tài chính
#page 608
153|3. Tài sản cố định vô hình
160|VI. Tài sản sinh học|B
161|1. Súc vật nuôi cho sản phẩm định kỳ
162|2. Súc vật nuôi lấy sản phẩm một lần
163|3. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần
170|VI. Bất động sản đầu tư|B
180|VII. Chi phí xây dựng cơ bản dở dang|B
190|VIII. Tài sản khác|B
191|1. Chi phí chờ phân bổ
192|2. Thuế GTGT được khấu trừ
193|3. Thuế và các khoản khác phải thu Nhà nước
194|4. Giao dịch mua bán lại trái phiếu Chính phủ
195|5. Tài sản thuế thu nhập hoãn lại
196|6. Tài sản khác
300|B - NỢ PHẢI TRẢ|B
311|1. Phải trả người bán
312|2. Người mua trả tiền trước
313|3. Phải trả về cổ tức, lợi nhuận
314|4. Thuế và các khoản phải nộp Nhà nước
315|5. Phải trả người lao động
316|6. Chi phí phải trả
317|7. Phải trả nội bộ về vốn kinh doanh
318|8. Phải trả nội bộ khác
319|9. Phải trả theo tiến độ hợp đồng xây dựng
320|10. Doanh thu chờ phân bổ
321|11. Phải trả khác
322|12. Vay và nợ thuê tài chính
323|13. Trái phiếu chuyển đổi
324|14. Cổ phiếu ưu đãi
325|15. Thuế thu nhập hoãn lại phải trả
326|16. Dự phòng phải trả
327|17. Quỹ khen thưởng, phúc lợi
328|18. Quỹ phát triển khoa học và công nghệ
329|19. Quỹ bình ổn giá
330|20. Giao dịch mua bán lại trái phiếu Chính phủ
400|C - VỐN CHỦ SỞ HỮU|B
#page 609
411|1. Vốn góp của chủ sở hữu
411a|- Cổ phiếu phổ thông có quyền biểu quyết
411b|- Cổ phiếu ưu đãi
412|2. Thặng dư vốn
413|3. Quyền chọn chuyển đổi trái phiếu
414|4. Vốn khác của chủ sở hữu
415|5. Cổ phiếu mua lại của chính mình (*)|N
416|6. Quỹ đầu tư phát triển
417|7. Quỹ khác thuộc vốn chủ sở hữu
418|8. Lợi nhuận sau thuế chưa phân phối
418a|- LNST chưa phân phối lũy kế đến cuối kỳ trước
418b|- LNST chưa phân phối kỳ này
440|TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)|B
"""

# 2.2 items a..đ of the guidance and the codes they name (a, b, đ name a code in the text; c, d, e name a group of indicators).
KLT_ITEM_CODE = {'a': '121', 'b': '122', 'đ': '140'}
KLT_GROUP_CODES = {
    'c': ['123', '124', '125'],
    'd': ['130', '131', '132', '133', '134', '135', '136', '137'],
    'e': ['150', '151', '152', '153', '160', '161', '162', '163', '170'],
}


def klt_guidance(cb9):
    lines = read_lines(cb9)[2986:3039]
    paras = paragraphs(lines)
    assert paras[0].startswith('2. Lập và trình bày Báo cáo tình hình tài chính của doanh nghiệp không đáp ứng giả định hoạt động liên tục'), paras[0]
    section = []   # blocks in source order: {id, text}
    for p in paras:
        m = re.match(r'^(2\.[123]\.|[a-eđ]\)) ', p)
        if p.startswith('2. Lập'):
            section.append({'id': '2', 'text': p})
        elif m and m.group(1).startswith('2.'):
            section.append({'id': m.group(1).rstrip('.'), 'text': p})
        elif m:
            section.append({'id': m.group(1)[0], 'text': p})
        else:
            section[-1]['text'] += '\n' + p
    return section


def build_klt(cb9):
    rows = parse_rows(KLT_ROWS)
    blocks = klt_guidance(cb9)
    # 2.2 items are the `a)`..`e)` blocks between 2.2 and 2.3; 2.1 has its own a) and b), which must not be taken for them
    after22 = []
    seen22 = False
    for b in blocks:
        if b['id'] == '2.2':
            seen22 = True
            continue
        if b['id'] == '2.3':
            break
        if seen22:
            after22.append(b)
    items = {}
    last = None
    for b in after22:
        if len(b['id']) == 1 and b['id'] in 'abcdđe':
            items[b['id']] = b['text']
            last = b['id']
        elif last:
            items[last] += '\n' + b['text']
    assert sorted(items) == ['a', 'b', 'c', 'd', 'e', 'đ'], sorted(items)
    for r in rows:
        for k, code in KLT_ITEM_CODE.items():
            if r['code'] == code:
                r['howTo'] = items[k]
                r['howToPdfPages'] = None
    # 2.1 a), b) belong to 2.1 (before 2.2): keep them as text; 2.2 a)..e) are in `items`, not repeated here
    keep = []
    seen22 = False
    for b in blocks:
        if b['id'] == '2.2':
            seen22 = True
            keep.append({'afterCode': None, 'text': b['text']})
        elif b['id'] == '2.3':
            seen22 = False
            keep.append({'afterCode': None, 'text': b['text']})
        elif not seen22:
            keep.append({'afterCode': None, 'text': b['text']})
    group_guidance = [{'item': k, 'codes': KLT_GROUP_CODES[k], 'codesBasis': 'suy ra từ tên chỉ tiêu nêu trong đoạn, không phải thông tư liệt kê mã số', 'text': items[k]}
                      for k in ('c', 'd', 'e')]
    cols = ['TÀI SẢN', 'Mã số', 'Thuyết minh', 'Số cuối năm (3)', 'Số đầu năm (3)']
    lay = layout('2. Báo cáo tình hình tài chính của doanh nghiệp không đáp ứng giả định hoạt động liên tục',
                 'Tại ngày ... tháng ... năm ... (1)', '(Áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục)',
                 'Đơn vị tính: .............', ['1', '2', '3', '4', '5'])
    lay['notesLabel'] = 'Ghi chú:'
    return statement(
        'B01-DNKLT', 'Mẫu số B 01 – DNKLT', 'Báo cáo tình hình tài chính của doanh nghiệp không đáp ứng giả định hoạt động liên tục',
        'BÁO CÁO TÌNH HÌNH TÀI CHÍNH', 'Tại ngày ... tháng ... năm ... (1)',
        '(Áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục)', cols, None, rows,
        [pdf_doc('trang tệp PDF 607 đến 609 (Phụ lục IV, mục 1, mục 2 của phụ lục: trang 6 đến 8)'),
         cb_doc('1577', 'mẫu báo cáo (trang 41 đến 45 của Công báo)'),
         cb_doc('1579', 'hướng dẫn lập, Phụ lục IV mục 2, phần B, điểm 2 (trang 88 đến 89 của Công báo)')],
        'trang tệp PDF 607, 608, 609 (ảnh 100 dpi): soát từng dòng, đủ 71 dòng', None,
        ['"lũy" ở 418a theo PDF ký số, trùng Công báo: soát lại ở 300 dpi ngày 2026-12-10 (lần soát đầu ở 100 dpi ghi nhầm là "luỹ")',
         'khoảng trắng trong "(Kèm theo Thông tư ...)" và "(440 = 300 + 400)" theo ảnh; mã số, tên và thứ tự khớp lớp chữ Công báo từng dòng',
         'ảnh in "VI. Bất động sản đầu tư" (số La Mã VI lặp lại, sau "VI. Tài sản sinh học") và "VII. Chi phí xây dựng cơ bản dở dang": giữ đúng như in; Công báo cũng in như vậy'],
        lay,
        notes=['(1) Những chỉ tiêu không có số liệu được miễn trình bày nhưng không được đánh lại "Mã số" chỉ tiêu.',
               '(2) Số liệu trong các chỉ tiêu có dấu (*) được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).',
               '(3) Đối với doanh nghiệp có kỳ kế toán năm là năm dương lịch (X) thì "Số cuối năm" có thể ghi là "31.12.X"; "Số đầu năm" có thể ghi là "01.01.X".'],
        extra={'howToSection': {
            'article': 'Phụ lục IV mục 2, phần B, điểm 2 (Công báo 1579+1580, trang 88 đến 89; PDF ký số: lập theo phần B ở trang tệp 688 trở đi)',
            'reference': 'Điểm 2.1: "Việc trình bày các chỉ tiêu ... được thực hiện tương tự như Báo cáo tình hình tài chính của doanh nghiệp khi đang hoạt động ngoại trừ một số điều chỉnh sau": hướng dẫn từng chỉ tiêu của B01-DN (tệp b01-dn.json) áp dụng, trừ các điều chỉnh dưới đây; mẫu này không có hướng dẫn riêng cho từng chỉ tiêu.',
            'sectionText': keep,
            'groupGuidance': group_guidance,
        }})


# ---------------------------------------------------------------- interim reports
def build_b01a():
    rows = parse_rows("""
#page 679
100|A - TÀI SẢN NGẮN HẠN\\n(100)=110+120+130+140+150|B
110|I. Tiền và các khoản tương đương tiền|B
111|1.Tiền
|... (*)||P
""")
    lay = layout('7. Báo cáo tình hình tài chính giữa niên độ (dạng đầy đủ)', 'Tại ngày ... tháng ... năm ...', '(Dạng đầy đủ)', 'Đơn vị tính: .............', ['1', '2', '3', '4', '5'])
    return statement(
        'B01a-DN', 'Mẫu số B 01a – DN', 'Báo cáo tình hình tài chính giữa niên độ (dạng đầy đủ)', 'BÁO CÁO TÌNH HÌNH TÀI CHÍNH GIỮA NIÊN ĐỘ',
        'Tại ngày ... tháng ... năm ...', '(Dạng đầy đủ)', ['TÀI SẢN', 'Mã số', 'Thuyết minh', 'Số cuối quý', 'Số đầu năm'], None, rows,
        [pdf_doc('trang tệp PDF 679 (Phụ lục IV, mục 1, mục 7 của phụ lục: trang 78)'), cb_doc('1579', 'trang 45 của Công báo')],
        'trang tệp PDF 679 (ảnh 150 dpi): soát đủ 4 dòng chỉ tiêu và dòng "... (*)"', None,
        ['mẫu chỉ in bốn dòng mẫu (100, 110, 111 và dòng "... (*)"): đúng như in, không phải thiếu dòng; dòng "... (*)" thay cho các chỉ tiêu còn lại của B01-DN',
         '"1.Tiền" in không có khoảng trắng sau dấu chấm theo ảnh (lớp chữ Công báo: "1. Tiền")'], lay)


def build_b02a():
    rows = parse_rows("""
#page 680
01|1. Doanh thu bán hàng và cung cấp dịch vụ
|... (*)||P
""")
    lay = layout('8. Báo cáo kết quả hoạt động kinh doanh giữa niên độ (dạng đầy đủ)', 'Kỳ kế toán từ ngày .... đến ngày ....', '(Dạng đầy đủ)', 'Đơn vị tính: ............', ['1', '2', '3', '4', '5', '6', '7'])
    groups = [{'label': 'Quý.....', 'columns': [3, 4]}, {'label': 'Luỹ kế từ đầu năm đến cuối quý này', 'columns': [5, 6]}]
    return statement(
        'B02a-DN', 'Mẫu số B 02a – DN', 'Báo cáo kết quả hoạt động kinh doanh giữa niên độ (dạng đầy đủ)', 'BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH GIỮA NIÊN ĐỘ',
        'Kỳ kế toán từ ngày .... đến ngày ....', '(Dạng đầy đủ)',
        ['CHỈ TIÊU', 'Mã số', 'Thuyết minh', 'Năm nay', 'Năm trước', 'Năm nay', 'Năm trước'], groups, rows,
        [pdf_doc('trang tệp PDF 680 (Phụ lục IV, mục 1, mục 8 của phụ lục: trang 79)'), cb_doc('1579', 'trang 46 của Công báo')],
        'trang tệp PDF 680 (ảnh 200 dpi, đầu bảng)', None,
        ['"Luỹ kế" theo PDF ký số (Công báo in "Lũy"); "quý này" in đúng "quý"',
         'mẫu chỉ in một dòng chỉ tiêu (mã 01) và dòng "... (*)"'], lay)


def build_b03a(kind):
    direct = kind == 'direct'
    if direct:
        rows = parse_rows("""
#page 681
|I. Lưu chuyển tiền từ hoạt động kinh doanh|B
01|1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác
02|2. Tiền chi trả cho người cung cấp hàng hóa và dịch vụ
|...(*)||P
""")
        sub, page, mid = '(Theo phương pháp trực tiếp)', '681', 'B03a-DN'
        corr = ['"Luỹ kế" và "quí này" theo ảnh (Công báo in "Lũy" và "quý"); "Chỉ tiêu" in chữ thường như ở cột đầu của B03-DN',
                'dòng "I. Lưu chuyển tiền từ hoạt động kinh doanh" in đậm không có mã số; mẫu in hai dòng chỉ tiêu (01, 02) và dòng "...(*)"']
        pages = 'trang tệp PDF 681 (Phụ lục IV, mục 1, mục 9 của phụ lục: trang 80)'
        cbp = 'trang 47 của Công báo'
        fname = 'b03a-dn-direct'
        eye = 'trang tệp PDF 681 (ảnh 200 dpi, đầu bảng)'
    else:
        rows = parse_rows("""
#page 682
|I. Lưu chuyển tiền từ hoạt động kinh doanh|B
01|1. Lợi nhuận trước thuế|BI
|2. Điều chỉnh cho các khoản|I
02|- Khấu hao TSCĐ và BĐSĐT
|... (*)||P
""")
        sub, mid = '(Theo phương pháp gián tiếp)', 'B03a-DN'
        corr = ['"Luỹ kế" và "quí này" theo ảnh (Công báo in "Lũy" và "quý")',
                'dòng "1. Lợi nhuận trước thuế" và "2. Điều chỉnh cho các khoản" in nghiêng; mã số 01 in đậm',
                'mẫu in hai dòng chỉ tiêu (01, 02), một dòng tiêu đề nhỏ và dòng "... (*)"']
        pages = 'trang tệp PDF 682 (Phụ lục IV, mục 1, mục 9 của phụ lục: trang 81; tiếp mục 9, phương pháp gián tiếp)'
        cbp = 'trang 48 của Công báo'
        fname = 'b03a-dn-indirect'
        eye = 'trang tệp PDF 682 (ảnh 150 dpi, đầu bảng)'
    lay = layout('9. Báo cáo lưu chuyển tiền tệ giữa niên độ (dạng đầy đủ)' if direct else None, 'Kỳ kế toán từ ngày .... đến ngày ....',
                 '(Dạng đầy đủ)', 'Đơn vị tính: ...........' if direct else 'Đơn vị tính: ........', ['1', '2', '3', '4', '5'])
    lay['subtitleLine2'] = sub
    groups = [{'label': 'Luỹ kế từ đầu năm đến cuối quí này', 'columns': [3, 4]}]
    out = statement(
        'B03a-DN', 'Mẫu số B 03a – DN', 'Báo cáo lưu chuyển tiền tệ giữa niên độ (dạng đầy đủ), %s' % ('phương pháp trực tiếp' if direct else 'phương pháp gián tiếp'),
        'BÁO CÁO LƯU CHUYỂN TIỀN TỆ GIỮA NIÊN ĐỘ', 'Kỳ kế toán từ ngày .... đến ngày ....', '(Dạng đầy đủ)\n' + sub,
        ['Chỉ tiêu', 'Mã số', 'Thuyết minh', 'Năm nay', 'Năm trước'], groups, rows,
        [pdf_doc(pages), cb_doc('1579', cbp)], eye, None, corr, lay)
    out['method'] = 'direct' if direct else 'indirect'
    return fname, out


def build_b01b():
    rows = parse_rows("""
#page 685
100|A - TÀI SẢN NGẮN HẠN\\n(100=110+120+130+140+150+ 160)|B
110|I. Tiền và các khoản tương đương tiền
120|II. Đầu tư tài chính ngắn hạn
130|III. Các khoản phải thu ngắn hạn
140|IV. Hàng tồn kho
150|V. Tài sản sinh học ngắn hạn
160|VI. Tài sản ngắn hạn khác
200|B - TÀI SẢN DÀI HẠN\\n(200 = 210 + 220 + 230 + 240 + 250 + 260 + 270)|B
210|I. Các khoản phải thu dài hạn
220|II. Tài sản cố định
230|III. Tài sản sinh học dài hạn
240|IV. Bất động sản đầu tư
250|V. Tài sản dở dang dài hạn
260|VI. Đầu tư tài chính dài hạn
270|VII. Tài sản dài hạn khác
280|TỔNG CỘNG TÀI SẢN (280 = 100 + 200)|B
|NGUỒN VỐN|B
300|A - NỢ PHẢI TRẢ (300 = 310 + 330)|B
310|I. Nợ ngắn hạn
330|II. Nợ dài hạn
400|B - VỐN CHỦ SỞ HỮU|B
440|TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)|B
""")
    lay = layout('11. Báo cáo tình hình tài chính giữa niên độ (dạng tóm lược)', 'Tại ngày ... tháng ... năm ...', '(Dạng tóm lược)', 'Đơn vị tính: .............', ['1', '2', '3', '4', '5'])
    return statement(
        'B01b-DN', 'Mẫu số B 01b – DN', 'Báo cáo tình hình tài chính giữa niên độ (dạng tóm lược)', 'BÁO CÁO TÌNH HÌNH TÀI CHÍNH GIỮA NIÊN ĐỘ',
        'Tại ngày ... tháng ... năm ...', '(Dạng tóm lược)', ['TÀI SẢN', 'Mã số', 'Thuyết minh', 'Số cuối quý', 'Số đầu năm'], None, rows,
        [pdf_doc('trang tệp PDF 685 (Phụ lục IV, mục 1, mục 11 của phụ lục: trang 84)'), cb_doc('1579', 'trang 51 đến 52 của Công báo')],
        'trang tệp PDF 685 (ảnh 100 dpi): soát đủ 22 dòng', None,
        ['công thức mã 100 in "(100=110+120+130+140+150+ 160)" (có khoảng trắng trước 160), theo ảnh; Công báo (lớp chữ) bỏ khoảng trắng đó',
         'mã 200 in "(200 = 210 + 220 + 230 + 240 + 250 + 260 + 270)"; mã 280, 300, 440 như in; chỉ A, B, "TỔNG CỘNG" và các mã 100, 200, 280, 300, 400, 440 in đậm; "Đơn vị tính" in dưới dòng "Tại ngày"'], lay)


def build_b02b():
    rows = parse_rows("""
#page 686
01|1. Doanh thu bán hàng và cung cấp dịch vụ
31|2. Doanh thu hoạt động tài chính và thu nhập khác
50|3. Tổng lợi nhuận kế toán trước thuế
60|4. Lợi nhuận sau thuế thu nhập doanh nghiệp
""")
    lay = layout('12. Báo cáo kết quả hoạt động kinh doanh giữa niên độ (dạng tóm lược)', 'Kỳ kế toán từ ngày .... đến ngày ....', '(Dạng tóm lược)', 'Đơn vị tính: ............', ['1', '2', '3', '4', '5', '6', '7'])
    groups = [{'label': 'Quý.....', 'columns': [3, 4]}, {'label': 'Luỹ kế từ đầu năm đến cuối quý này', 'columns': [5, 6]}]
    return statement(
        'B02b-DN', 'Mẫu số B 02b – DN', 'Báo cáo kết quả hoạt động kinh doanh giữa niên độ (dạng tóm lược)', 'BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH GIỮA NIÊN ĐỘ',
        'Kỳ kế toán từ ngày .... đến ngày ....', '(Dạng tóm lược)',
        ['CHỈ TIÊU', 'Mã số', 'Thuyết minh', 'Năm nay', 'Năm trước', 'Năm nay', 'Năm trước'], groups, rows,
        [pdf_doc('trang tệp PDF 686 (Phụ lục IV, mục 1, mục 12 của phụ lục: trang 85)'), cb_doc('1579', 'trang 53 của Công báo')],
        'trang tệp PDF 686 (ảnh 100 dpi): soát đủ 4 dòng', None,
        ['"Luỹ kế" theo PDF ký số (Công báo in "Lũy"); mẫu in bốn chỉ tiêu 01, 31, 50, 60'], lay)


def build_b03b():
    rows = parse_rows("""
#page 687
20|1. Lưu chuyển tiền thuần từ hoạt động kinh doanh
30|2. Lưu chuyển tiền thuần từ hoạt động đầu tư
40|3. Lưu chuyển tiền thuần từ hoạt động tài chính
50|4. Lưu chuyển tiền thuần trong kỳ (50= 20+30+40)
60|5. Tiền và tương đương tiền đầu kỳ
61|6. Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ
62|7. Ảnh hưởng của việc tái phân loại các khoản tương đương tiền cuối kỳ
70|8. Tiền và tương đương tiền cuối kỳ (70 = 50+60+61+62)
""")
    lay = layout('13. Báo cáo lưu chuyển tiền tệ giữa niên độ (dạng tóm lược)', 'Kỳ kế toán từ ngày .... đến ngày ....', '(Dạng tóm lược)', 'Đơn vị tính: ...........', ['1', '2', '3', '4', '5', '6', '7'])
    groups = [{'label': 'Quý.....', 'columns': [3, 4]}, {'label': 'Luỹ kế từ đầu năm đến cuối quý này', 'columns': [5, 6]}]
    out = statement(
        'B03b-DN', 'Mẫu số B 03b – DN', 'Báo cáo lưu chuyển tiền tệ giữa niên độ (dạng tóm lược)', 'BÁO CÁO LƯU CHUYỂN TIỀN TỆ',
        'Kỳ kế toán từ ngày .... đến ngày ....', '(Dạng tóm lược)',
        ['CHỈ TIÊU', 'Mã số', 'Thuyết minh', 'Năm nay', 'Năm trước', 'Năm nay', 'Năm trước'], groups, rows,
        [pdf_doc('trang tệp PDF 687 (Phụ lục IV, mục 1, mục 13 của phụ lục: trang 86)'), cb_doc('1579', 'trang 54 đến 55 của Công báo')],
        'trang tệp PDF 687 (ảnh 100 dpi): soát đủ 8 dòng', None,
        ['tiêu đề in "BÁO CÁO LƯU CHUYỂN TIỀN TỆ" không có "GIỮA NIÊN ĐỘ" (khác B03a); mẫu chỉ có một dạng, không tách trực tiếp và gián tiếp',
         'công thức mã 50 in "(50= 20+30+40)" và mã 70 in "(70 = 50+60+61+62)" như ảnh; Công báo (lớp chữ) viết "(50 = 20 + 30 + 40)" và "(70 = 50+60+61+62)"',
         '"Luỹ kế" theo PDF ký số; "Đơn vị tính" in đậm dưới dòng "Kỳ kế toán"'], lay)
    return out


# ---------------------------------------------------------------- B09a
B09A_ROWS = [
    ('section', 'I.', 'I. Đặc điểm hoạt động của doanh nghiệp'),
    ('part', '1.', '1. Hình thức sở hữu vốn.'),
    ('part', '2.', '2. Lĩnh vực kinh doanh.'),
    ('part', '3.', '3. Ngành nghề kinh doanh.'),
    ('part', '4.', '4. Đặc điểm hoạt động kinh doanh của doanh nghiệp trong kỳ kế toán có ảnh hưởng đến Báo cáo tài chính.'),
    ('section', 'II.', 'II. Kỳ kế toán, đơn vị tiền tệ sử dụng trong kế toán'),
    ('part', '1.', '1. Kỳ kế toán năm (bắt đầu từ ngày .../.../... kết thúc vào ngày .../.../...).'),
    ('part', '2.', '2. Đơn vị tiền tệ sử dụng trong kế toán.'),
    ('section', 'III.', 'III. Chuẩn mực và chế độ kế toán áp dụng'),
    ('part', '1.', '1. Chế độ kế toán áp dụng.'),
    ('part', '2.', '2. Tuyên bố về việc tuân thủ Chuẩn mực kế toán Việt Nam và Chế độ kế toán'),
    ('part', '3.', '3. Hình thức kế toán áp dụng.'),
    ('section', 'IV.', 'IV. Các chính sách kế toán áp dụng'),
    ('text', None, 'Doanh nghiệp phải công bố việc lập Báo cáo tài chính giữa niên độ và Báo cáo tài chính năm gần nhất là cùng áp dụng các chính sách kế toán như nhau. Trường hợp có thay đổi thì phải mô tả sự thay đổi và nêu rõ ảnh hưởng của những thay đổi đó.'),
    ('section', 'VI.', 'VI. Các sự kiện hoặc giao dịch trọng yếu trong kỳ kế toán giữa niên độ'),
    ('part', '1.', '1. Giải thích về tính thời vụ hoặc tính chu kỳ của các hoạt động kinh doanh trong kỳ kế toán giữa niên độ.'),
    ('part', '2.', '2. Trình bày tính chất và giá trị của các khoản mục ảnh hưởng đến tài sản, nợ phải trả, nguồn vốn chủ sở hữu, thu nhập thuần hoặc các luồng tiền được coi là yếu tố không bình thường do tính chất, quy mô hoặc tác động của chúng.'),
    ('part', '3.', '3. Trình bày những biến động trong nguồn vốn chủ sở hữu và giá trị luỹ kế tính đến ngày lập Báo cáo tài chính giữa niên độ, cũng như phần thuyết minh tương ứng mang tính so sánh của cùng kỳ kế toán trên của niên độ trước gần nhất.'),
    ('part', '4.', '4. Tính chất và giá trị của những thay đổi trong các ước tính kế toán đã được báo cáo trong báo cáo giữa niên độ trước của niên độ kế toán hiện tại hoặc những thay đổi trong các ước tính kế toán đã được báo cáo trong các niên độ trước, nếu những thay đổi này có ảnh hưởng trọng yếu đến kỳ kế toán giữa niên độ hiện tại.'),
    ('part', '5.', '5. Trình bày việc phát hành, mua lại và hoàn trả các chứng khoán nợ và chứng khoán vốn.'),
    ('part', '6.', '6. Cổ tức đã trả (tổng số hay trên mỗi cổ phần) của cổ phiếu phổ thông và cổ phiếu ưu đãi (áp dụng cho công ty cổ phần).'),
    ('part', '7.', '7. Trình bày doanh thu và kết quả kinh doanh bộ phận theo lĩnh vực kinh doanh hoặc khu vực địa lý dựa trên cơ sở phân chia của báo cáo bộ phận (Áp dụng cho công ty niêm yết).'),
    ('part', '8.', '8. Trình bày những sự kiện trọng yếu phát sinh sau ngày kết thúc kỳ kế toán giữa niên độ chưa được phản ánh trong Báo cáo tài chính giữa niên độ đó.'),
    ('part', '9.', '9. Trình bày những thay đổi trong các khoản nợ tiềm tàng hoặc tài sản tiềm tàng kể từ ngày kết thúc kỳ kế toán năm gần nhất.'),
    ('part', '10.', '10. Các thông tin khác.'),
]
B09A_PAGE = {0: 683, 14: 683}  # rows 1..15 are on page 683, the rest on 684


def build_b09a(cb10):
    rows = []
    for i, (typ, num, name) in enumerate(B09A_ROWS, 1):
        level = 1 if typ == 'section' else 2
        rows.append({'order': i, 'type': typ, 'level': level, 'number': num, 'code': None, 'note': None, 'name': name, 'table': None, 'values': None,
                     'pdfPage': 683 if i <= 16 else 684})
    lay = {
        'beforeSection': [],
        'sectionHeading': '10. Bản thuyết minh Báo cáo tài chính chọn lọc',
        'headerLeft': HEAD_LEFT,
        'periodLine': 'Kỳ kế toán từ ngày .... đến ngày ....',
        'subtitleLine': None,
        'unitLine': None,
        'columnNumbers': None,
        'signature': {'dateLine': SIGN['approvalLine'], 'signers': [{'title': t, 'hint': h} for t, h in zip(SIGN['titles'], SIGN['hints'])]},
        'notesLabel': None,
    }
    e2b = paragraphs(read_lines(cb10)[1108:1112])
    assert e2b and e2b[0].startswith('b) Khi lập Báo cáo tài chính giữa niên độ'), e2b[:1]
    return {
        'form': 'B09a-DN',
        'formLine': 'Mẫu số B 09a - DN',
        'issuedLine': ISSUED,
        'heading': 'Bản thuyết minh Báo cáo tài chính chọn lọc',
        'title': 'BẢN THUYẾT MINH BÁO CÁO TÀI CHÍNH CHỌN LỌC',
        'dateLine': 'Kỳ kế toán từ ngày .... đến ngày ....',
        'subtitle': None,
        'source': source(
            [pdf_doc('trang tệp PDF 683 đến 684 (Phụ lục IV, mục 1, mục 10 của phụ lục: trang 82 đến 83); mục 14 ở trang tệp 687 chỉ dẫn "Thực hiện theo Mẫu số B09a-DN"'),
             cb_doc('1579', 'trang 49 đến 50 của Công báo; mục 14 ở trang 55')],
            'trang tệp PDF 683, 684 (ảnh 100 dpi): soát từng dòng, đủ 25 dòng', None,
            ['"luỹ kế" ở VI.3 theo PDF ký số (Công báo in "lũy")',
             'mẫu in các mục I, II, III, IV, VI (không có mục V): giữ đúng như in; Công báo cùng in như vậy',
             'mẫu không có bảng nào, các dòng "1., 2., ..." là nhãn của phần chữ do kế toán viết'], ),
        'rows': rows,
        'tables': [],
        'layout': lay,
        'signatureBlock': dict(SIGN),
        'guide': {
            'article': 'Phụ lục IV mục 2, phần E, điểm 2.b (Công báo 1581+1582, trang 36)',
            'note': 'Phụ lục IV mục 2 không có hướng dẫn lập riêng cho từng phần của B09a; đoạn dưới đây là chỗ duy nhất nói về Bản thuyết minh chọn lọc của báo cáo giữa niên độ. Mục 14 của Phụ lục IV mục 1 (cả B01b, B02b, B03b) chỉ nói "Thực hiện theo Mẫu số B09a-DN".',
            'paragraphs': e2b,
        },
    }


# ---------------------------------------------------------------- interim: what the text says about guidance
def interim_guidance(cb10):
    d11 = paragraphs(read_lines(cb10)[159:168])
    assert d11[0].startswith('1.1. Việc lập và trình bày báo cáo lưu chuyển tiền tệ hàng năm và các kỳ kế toán giữa niên độ'), d11[:1]
    return {
        'note': 'Phụ lục IV mục 2 không có hướng dẫn lập riêng cho mẫu giữa niên độ và không nói mẫu giữa niên độ dùng lại hướng dẫn của mẫu năm (đã đọc hết mục 2: chỉ có hai chỗ nhắc báo cáo giữa niên độ, dưới đây). Điều 17 khoản 4 chỉ nói biểu mẫu "được hướng dẫn tại Phụ lục IV".',
        'statements': [
            {'article': 'Phụ lục IV mục 2, phần D, điểm 1.1 (Công báo 1581+1582, trang 7)', 'text': ' '.join(d11)},
        ],
    }


def main():
    cb9, cb10, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    guid = interim_guidance(cb10)
    files = {'b01-dnklt': build_klt(cb9), 'b01a-dn': build_b01a(), 'b02a-dn': build_b02a(), 'b01b-dn': build_b01b(), 'b02b-dn': build_b02b(),
             'b03b-dn': build_b03b(), 'b09a-dn': build_b09a(cb10)}
    for kind in ('direct', 'indirect'):
        name, doc = build_b03a(kind)
        files[name] = doc
    # Two-way spellings (lí/lý, luỹ/lũy, hoá/hóa, quí/quý, tuỳ/tùy ...): every place was read on the signed scan; this pass changed one.
    pages = {'b01-dnklt': 'trang tệp PDF 607 đến 609 và 721 đến 722 (hướng dẫn)', 'b01a-dn': 'trang tệp PDF 679', 'b02a-dn': 'trang tệp PDF 680',
             'b03a-dn-direct': 'trang tệp PDF 681', 'b03a-dn-indirect': 'trang tệp PDF 682', 'b09a-dn': 'trang tệp PDF 683 đến 684',
             'b01b-dn': 'trang tệp PDF 685', 'b02b-dn': 'trang tệp PDF 686', 'b03b-dn': 'trang tệp PDF 687'}
    changed = {'b01-dnklt': [{'where': 'rows, mã 418a', 'was': 'luỹ kế', 'now': 'lũy kế', 'pdfPage': 609, 'printedPage': 8}]}
    for name, doc in files.items():
        if name not in ('b01-dnklt', 'b09a-dn'):
            doc['howToSection'] = guid
        doc['source']['verifiedAgainst']['spelling'] = spelling_review(doc, changed.get(name, []), pages[name])
        if name in changed:
            doc['source']['verifiedAgainst']['spelling']['changes'] = changed[name]
        write_json(os.path.join(out, name + '.json'), doc)
        print(name, len(doc['rows']), 'rows')


if __name__ == '__main__':
    main()
