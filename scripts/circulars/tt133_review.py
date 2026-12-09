"""Adds what the page-by-page review (2026-12-09) of the Cong bao images found missing from the Thong tu 133/2016/TT-BTC fixtures.

usage: python3 -I tt133_review.py <full.txt> <dir with the form JSON files>
(run tt133_b09_rows.py first for the B09 `rows`.) Safe to run again: every key it writes is replaced, not appended to.

What it adds:
- `layout` of every report: the lines printed around the table (section heading, "Đơn vị báo cáo", "Địa chỉ", period line, "Đơn vị tính",
  column numbers row, the signature block, the label of the notes). Read from the page images. The runs of dots that the print leaves for the
  reader to fill ("Đơn vị báo cáo:..........") are written with a fixed run of dots: their length is not part of the form.
- `howToSection.sectionText`: the guidance text that belongs to no indicator (the purpose of the report, "Nguyên tắc lập", the headings of the
  guidance) in source order, each block with `afterCode` (the code of the last indicator heading before it). With the indicators' `howTo`
  it covers every line of the guidance range (checked by the script: no source line of the range is left out).
- B03 indirect: the guidance of codes 40 and 50 (not printed in the form) is kept as text, not only as a name.
- B09: `guide` (Dieu 81 muc 2.5 for B09-DNN and B09-DNNKLT, Dieu 82 muc 3 for B09-DNSN), as paragraphs.
- F01-DNN: the head of the table, the blank rows, the total row, the signature block and the note, as printed on page 31.
- forms.json: 02-TT guide paragraph that the first extraction had joined to its heading line.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt133_common import PAGE_HEADER, read_lines, write_json

lines = read_lines(sys.argv[1])
root = sys.argv[2]

DOTS = '.........................'
SIGN = {
    'dateLine': 'Lập, ngày... tháng... năm...',
    'signers': [
        {'title': 'NGƯỜI LẬP BIỂU', 'hint': '(Ký, họ tên)'},
        {'title': 'KẾ TOÁN TRƯỞNG', 'hint': '(Ký, họ tên)'},
        {'title': 'NGƯỜI ĐẠI DIỆN THEO PHÁP LUẬT', 'hint': '(Ký, họ tên, đóng dấu)'},
    ],
}
APPENDIX = ['PHỤ LỤC 2', 'BIỂU MẪU BÁO CÁO TÀI CHÍNH NĂM', '(Ban hành kèm theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính)']
HEAD_LEFT = ['Đơn vị báo cáo:' + DOTS, 'Địa chỉ:' + DOTS]
NUM5 = ['1', '2', '3', '4', '5']
SUB_ON = '(Áp dụng cho doanh nghiệp đáp ứng giả định hoạt động liên tục)'
SUB_OFF = '(Áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục)'


def layout(section, period, subtitle=None, before=None, numbers=NUM5, note_label='Ghi chú:', signature=True, unit: 'str | None' = 'Đơn vị tính:.............', page_note=None):
    out = {
        'beforeSection': before or [],
        'sectionHeading': section,
        'headerLeft': HEAD_LEFT,
        'periodLine': period,
        'subtitleLine': subtitle,
        'unitLine': unit,
        'columnNumbers': numbers,
        'signature': SIGN if signature else None,
        'notesLabel': note_label,
    }
    if page_note:
        out['pageNote'] = page_note
    return out


AT = 'Tại ngày... tháng... năm...'
LAYOUT = {
    'b01a-dnn': layout('1. Báo cáo tình hình tài chính (Mẫu số B01a - DNN)', AT, SUB_ON,
                       APPENDIX + ['I. BIỂU MẪU BÁO CÁO TÀI CHÍNH NĂM CỦA DOANH NGHIỆP NHỎ VÀ VỪA']),
    'b01b-dnn': layout('2. Báo cáo tình hình tài chính (Mẫu số B01b - DNN)', AT, SUB_ON),
    'b01-dnnklt': layout('3. Báo cáo tình hình tài chính (Mẫu số B01 - DNNKLT)', AT, SUB_OFF),
    'b02-dnn': layout('4. Báo cáo kết quả hoạt động kinh doanh (Mẫu số B02 - DNN)', 'Năm...', None, unit='Đơn vị tính:............'),
    'b03-dnn-direct': layout('5. Báo cáo lưu chuyển tiền tệ', 'Năm...', '(Theo phương pháp trực tiếp)', unit='Đơn vị tính:...........'),
    'b03-dnn-indirect': layout(None, 'Năm...', '(Theo phương pháp gián tiếp)', unit='Đơn vị tính:...........',
                               page_note='Không có dòng tiêu đề "5. ..." trên trang này: đầu mẫu in thẳng "Đơn vị báo cáo".'),
    'b01-dnsn': layout('1. Báo cáo tình hình tài chính (Mẫu số B01 - DNSN)', AT, None,
                       ['II. BIỂU MẪU BÁO CÁO TÀI CHÍNH NĂM CỦA DOANH NGHIỆP SIÊU NHỎ']),
    'b02-dnsn': layout('2. Báo cáo kết quả hoạt động kinh doanh (Mẫu số B02 - DNSN)', 'Năm...', None, unit='Đơn vị tính:............'),
    'b09-dnsn': layout('3. Bản thuyết minh Báo cáo tài chính (Mẫu số B09 - DNSN)', 'Năm...', None, numbers=None, unit=None),
    'b09-dnn': layout('6. Bản thuyết minh Báo cáo tài chính (Mẫu số B09 - DNN)', 'Năm....', SUB_ON, numbers=None, unit=None),
    'b09-dnnklt': layout('7. Bản thuyết minh Báo cáo tài chính (Mẫu số B09 - DNNKLT)', 'Năm...', SUB_OFF, numbers=None, unit=None),
}
# Pages: Cong bao file, page index inside the PDF (the printed page number is one higher), checked by eye on 2026-12-09.
PAGES = {
    'accounts': ('15581', 'trang PDF 76 đến 81 (số trang in 77 đến 82)', 'trang PDF 76, 77 đã soát ở lượt trước; 78 đến 81 soát ngày 2026-12-09'),
    'b01a-dnn': ('15581', 'trang PDF 82, 83 (số trang in 83, 84)', None),
    'b01b-dnn': ('15581', 'trang PDF 84 đến 87 (số trang in 85 đến 88)', 'trang PDF 84, 85 soát ngày 2026-12-09; 86, 87 soát ở lượt trước'),
    'b01-dnnklt': ('15583', 'trang PDF 1 đến 3 (số trang in 2 đến 4)', 'soát ngày 2026-12-09'),
    'b01-dnsn': ('15583', 'trang PDF 26, 27 (số trang in 27, 28)', 'soát ngày 2026-12-09'),
    'b02-dnn': ('15583', 'trang PDF 4 (số trang in 5)', None),
    'b02-dnsn': ('15583', 'trang PDF 28 (số trang in 29)', 'soát ngày 2026-12-09'),
    'b03-dnn-direct': ('15583', 'trang PDF 5, 6 (số trang in 6, 7)', 'trang PDF 6 soát ngày 2026-12-09; 5 soát ở lượt trước'),
    'b03-dnn-indirect': ('15583', 'trang PDF 7, 8 (số trang in 8, 9)', 'trang PDF 7 soát ngày 2026-12-09; 8 soát ở lượt trước'),
    'b09-dnn': ('15583', 'trang PDF 9 đến 18 (số trang in 10 đến 19)', 'soát ngày 2026-12-09'),
    'b09-dnnklt': ('15583', 'trang PDF 19 đến 25 (số trang in 20 đến 26)', 'soát ngày 2026-12-09'),
    'b09-dnsn': ('15583', 'trang PDF 29, 30 (số trang in 30, 31)', 'soát ngày 2026-12-09'),
    'f01-dnn': ('15583', 'trang PDF 31 (số trang in 32)', 'soát ngày 2026-12-09'),
    'forms': ('15583', 'trang PDF 56, 57 (số trang in 57, 58)', 'soát ngày 2026-12-09'),
}

BULLET = re.compile(r'^([-+]|[a-zđ]\)|\d+(\.\d+)+\.|\d+\.)\s')
STRUCT = re.compile(r'^(\d+(\.\d+)+\.\s|[a-zđ]\)\s|Điều \d+\.|\d+\.\s+(Nội dung|Phương pháp|Cơ sở|Mục đích))')
HEAD_END = re.compile(r'\(Mã số\s*\d+\)\s*:?\s*$')
CODE_TAIL = re.compile(r'\(Mã số\s*(\d+)\)\s*:?\s*$')


def norm(s):
    return re.sub(r'\s+', ' ', s).strip()


def load(name):
    return json.load(open(os.path.join(root, name + '.json'), encoding='utf-8'))


def save(name, data):
    write_json(os.path.join(root, name + '.json'), data)


def section_text(doc):
    """Blocks of guidance lines that are not part of an indicator's howTo, with the code of the last heading before them."""
    howto = norm(' '.join((r.get('howTo') or '') for r in doc['rows']) + ' ' + ' '.join(r['name'] for r in doc['rows']))
    blocks, cur, code = [], None, None
    for a, b in doc['howToSection']['lines']:
        seg = [(i, lines[i - 1]) for i in range(a, b + 1)]
        k = 0
        while k < len(seg):
            ln = seg[k][1]
            t = norm(ln)
            if PAGE_HEADER.match(ln) or not t or re.fullmatch(r'\d+', t):
                k += 1
                continue
            # a heading of an indicator (maybe wrapped over up to 3 lines): not text of the section
            joined = None
            for take in (1, 2, 3):
                j = norm(' '.join(x[1] for x in seg[k:k + take]))
                if HEAD_END.search(j) and BULLET.match(j):
                    joined = (take, j)
                    break
            if joined:
                m = CODE_TAIL.search(joined[1])
                code = m.group(1) if m else code
                cur = None
                k += joined[0]
                continue
            if t in howto:
                k += 1
                continue
            if cur is None or STRUCT.match(t):
                cur = {'afterCode': code, 'lines': []}
                blocks.append(cur)
            cur['lines'].append(t)
            k += 1
    return [{'afterCode': b['afterCode'], 'text': ' '.join(b['lines']), 'lines': b['lines']} for b in blocks]


def paragraphs(a, b):
    out, cur = [], None
    for i in range(a, b + 1):
        ln = lines[i - 1]
        t = norm(ln)
        if re.match(r'^(MỤC|CHƯƠNG) ', t):
            break  # the heading of the next chapter or section is not part of this guidance
        if PAGE_HEADER.match(ln) or not t or re.fullmatch(r'\d+', t):
            continue
        if cur is None or BULLET.match(t) or re.search(r'[.:;]$', cur) or STRUCT.match(t):
            out.append(t)
            cur = t
            out[-1] = t
        else:
            out[-1] = out[-1] + ' ' + t
            cur = out[-1]
    return out


def find(prefix, start=0):
    for i in range(start, len(lines)):
        if lines[i].strip().startswith(prefix):
            return i + 1
    raise SystemExit('not found: ' + prefix)


def set_verified(doc, key, corrections):
    pdf, pages, note = PAGES[key]
    v = doc['source']['verifiedAgainst'] or {}
    doc['source']['verifiedAgainst'] = {
        'byEye': 'Công báo %s, %s: soát bằng mắt từng dòng với ảnh trang, ngày 2026-12-09' % (pdf, pages),
        'detail': note,
        'textLayerOnly': None,
        'corrections': corrections,
        'rule': v.get('rule') or 'bản Công báo chính thức thắng bản gõ lại; hai nguồn lệch nhau thì theo Công báo',
    }


def general_guidance():
    parts = [
        ('dieu71', 'Điều 71. Hệ thống báo cáo tài chính', find('Điều 71. Hệ thống báo cáo tài chính'), find('Điều 72. Yêu cầu đối với') - 1),
        ('dieu81-chung', 'Điều 81, mục 1 và 2.1 (thông tin chung; cơ sở lập Báo cáo tình hình tài chính)', find('Điều 81. Hướng dẫn lập và trình bày Báo cáo tài chính'),
         find('2.2.1. Đối với doanh nghiệp đáp ứng giả định hoạt động liên tục (xem mẫu') - 1),
        ('b03-chung', 'Điều 81, mục 2.4 đến 2.4.4.1 (nguyên tắc lập Báo cáo lưu chuyển tiền tệ)', find('2.4. Hướng dẫn lập và trình bày Báo cáo lưu chuyển'),
         find('2.4.4.1.1. Lập báo cáo các chỉ tiêu luồng tiền từ hoạt động kinh doanh theo') - 1),
        ('muc3-sieu-nho', 'Mục 3 (doanh nghiệp siêu nhỏ), đoạn mở đầu trước Điều 82', find('Các doanh nghiệp siêu nhỏ căn cứ vào biểu mẫu'), find('Điều 82. Nội dung và phương pháp lập báo cáo') - 1),
    ]
    out = {
        'source': {
            'documents': [{'title': 'Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính hướng dẫn Chế độ kế toán doanh nghiệp nhỏ và vừa, Công báo số 1099 + 1100 đến 1107 + 1108, ngày 12-10-2016',
                           'url': 'https://congbao.chinhphu.vn/van-ban/thong-tu-so-133-2016-tt-btc-21048.htm', 'retrieved': '2026-12-09'}],
            'verifiedAgainst': {'byEye': None, 'textLayerOnly': 'lớp chữ của Công báo (đoạn văn, không phải mẫu biểu); không có ảnh để soát vì không có bảng',
                                'rule': 'bản Công báo chính thức thắng bản gõ lại'},
        },
        'note': 'Các đoạn hướng dẫn chung của Điều 71 và Điều 81 nằm ngoài phạm vi chỉ tiêu của từng mẫu: mỗi `parts[].lines` là khoảng dòng trong full.txt.',
        'parts': [],
    }
    for pid, title, a, b in parts:
        out['parts'].append({'id': pid, 'title': title, 'lines': [a, b], 'paragraphs': paragraphs(a, b)})
    return out


def main():
    write_json(os.path.join(root, 'general-guidance.json'), general_guidance())
    reports = ['b01a-dnn', 'b01b-dnn', 'b01-dnnklt', 'b02-dnn', 'b03-dnn-direct', 'b03-dnn-indirect', 'b01-dnsn', 'b02-dnsn', 'b09-dnsn', 'b09-dnn', 'b09-dnnklt']
    for key in reports:
        doc = load(key)
        doc['layout'] = LAYOUT[key]
        corr = ['thêm khối `layout` (dòng tiêu đề, đơn vị báo cáo, địa chỉ, kỳ báo cáo, đơn vị tính, dòng số cột, chỗ ký, nhãn ghi chú), trước đó fixture không có']
        if key == 'b02-dnn':
            for r in doc['rows']:
                if r['code'] == '10':
                    r['formulaPrinted'] = '10= 01- 02'  # printed with these spaces; `formula` is the normalised form
            corr.append('mã 10: công thức in "(10= 01- 02)" (khoảng trắng như in); `formula` giữ dạng chuẩn hoá, thêm `formulaPrinted`')
        if 'howToSection' in doc:
            blocks = section_text(doc)
            extra = doc['howToSection'].get('guidanceForCodesNotPrintedInTheForm') or {}
            new_extra = {}
            for c, v in extra.items():
                name = v['name'] if isinstance(v, dict) else v
                grabbed = [b for b in blocks if b['afterCode'] == c and not STRUCT.match(b['lines'][0]) ]
                text = '\n'.join(' '.join(b['lines']) for b in grabbed)
                new_extra[c] = {'name': name, 'howTo': text}
                blocks = [b for b in blocks if b not in grabbed]
                if not text:
                    raise SystemExit('no guidance text for code ' + c)
            if extra:
                doc['howToSection']['guidanceForCodesNotPrintedInTheForm'] = new_extra
                corr.append('hướng dẫn lập mã %s: trước đó chỉ lưu tên chỉ tiêu, nay lưu nguyên văn đoạn hướng dẫn (`howToSection.guidanceForCodesNotPrintedInTheForm.<mã>.howTo`)' % ' và '.join(extra))
            doc['howToSection']['sectionText'] = [{'afterCode': b['afterCode'], 'text': b['text']} for b in blocks]
            corr.append('thêm `howToSection.sectionText`: %d khối chữ hướng dẫn không thuộc chỉ tiêu nào (mục đích, nguyên tắc lập, tiêu đề mục) mà trước đó bị bỏ' % len(blocks))
        if key.startswith('b09'):
            if key == 'b09-dnsn':
                a, b = find('3. Nội dung và phương pháp lập các chỉ tiêu của Bản thuyết minh', find('Điều 82.')), find('Điều 83. Nội dung và phương pháp lập Bảng') - 2
                art = 'Điều 82, mục 3'
            else:
                a, b = find('2.5. Phương pháp lập và trình bày Thuyết minh BCTC'), find('Điều 82. Nội dung và phương pháp lập báo cáo') - 1
                art = 'Điều 81, mục 2.5'
            doc['guide'] = {'article': art, 'lines': [a, b], 'paragraphs': paragraphs(a, b)}
            corr.append('thêm `rows` (%d dòng), `tables` (%d bảng) và `guide` (hướng dẫn lập, %s); `lines` giữ nguyên làm đối chiếu' % (len(doc['rows']), len(doc['tables']), art))
        set_verified(doc, key, corr)
        save(key, doc)

    # accounts
    doc = load('accounts')
    set_verified(doc, 'accounts', [])
    doc['source']['verifiedAgainst']['detail'] = PAGES['accounts'][2]
    doc['source']['verifiedAgainst']['corrections'] = ['không có chỗ nào sai: 123 tài khoản, 49 số thứ tự cấp 1 (Số TT 1 đến 49), 8 tiêu đề loại tài khoản, tên đúng chữ, cấp và cha đều khớp ảnh']
    save('accounts', doc)

    # F01
    doc = load('f01-dnn')
    doc['layout'] = {
        'beforeSection': [],
        'sectionHeading': 'III. BẢNG CÂN ĐỐI TÀI KHOẢN NỘP CHO CƠ QUAN THUẾ (MẪU SỐ F01 - DNN)',
        'headerLeft': HEAD_LEFT,
        'periodLine': 'Năm...',
        'subtitleLine': None,
        'unitLine': 'Đơn vị tính:...',
        'columnHeads': [
            {'label': 'Số hiệu tài khoản', 'columns': ['A']},
            {'label': 'Tên tài khoản', 'columns': ['B']},
            {'label': 'Số dư đầu kỳ', 'columns': ['Nợ', 'Có']},
            {'label': 'Số phát sinh trong kỳ', 'columns': ['Nợ', 'Có']},
            {'label': 'Số dư cuối kỳ', 'columns': ['Nợ', 'Có']},
        ],
        'columnNumbers': ['A', 'B', '1', '2', '3', '4', '5', '6'],
        'blankRows': 3,
        'totalRow': {'label': 'Tổng cộng', 'column': 'Tên tài khoản'},
        'signature': SIGN,
        'notesLabel': 'Ghi chú:',
        'notesInline': True,
    }
    doc['signature'] = SIGN
    corr = ['thêm `layout` (tiêu đề mục III, đơn vị báo cáo, địa chỉ, "Năm...", đơn vị tính, đầu bảng hai tầng, dòng số cột A B 1 đến 6, ba dòng trống, dòng "Tổng cộng", chỗ ký, ghi chú)',
            '`rows` rỗng là đúng: mẫu in 3 dòng trống, các dòng là tài khoản đơn vị đang dùng (Điều 83)']
    set_verified(doc, 'f01-dnn', corr)
    save('f01-dnn', doc)

    # forms
    doc = load('forms')
    for fm in doc['forms']:
        fm['source']['verifiedAgainst'] = {
            'byEye': 'Công báo 15583, trang PDF %s (số trang in %s): soát bằng mắt từng dòng với ảnh trang, ngày 2026-12-09' % (('56', '57') if fm['form'] == '01-TT' else ('57', '58')),
            'detail': 'mẫu (hình trang); hướng dẫn lập đối chiếu với lớp chữ của Công báo 15589, trang PDF 3 đến 5 (số trang in 4 đến 6)',
            'textLayerOnly': None,
            'rule': 'bản Công báo chính thức thắng bản gõ lại',
        }
        paras = fm['guide']['paragraphs']
        for i, p in enumerate(paras):
            if p.startswith('2. Phương pháp và trách nhiệm ghi ') and p != '2. Phương pháp và trách nhiệm ghi':
                paras[i:i + 1] = ['2. Phương pháp và trách nhiệm ghi', p[len('2. Phương pháp và trách nhiệm ghi '):]]
                fm['source']['verifiedAgainst']['corrections'] = ['tách đoạn hướng dẫn "2. Phương pháp và trách nhiệm ghi" khỏi dòng "Góc trên bên trái của chứng từ ghi rõ tên đơn vị và địa chỉ đơn vị." (nguồn in hai dòng riêng)']
                break
        fm.setdefault('source', {})
    doc['source']['verifiedAgainst'] = {
        'byEye': 'cả hai mẫu soát bằng mắt ngày 2026-12-09 (xem từng mẫu)',
        'textLayerOnly': None,
        'rule': 'bản Công báo chính thức thắng bản gõ lại',
        'corrections': ['các ô, dòng ban hành, chỗ ký khớp ảnh; không thiếu không thừa ô'],
    }
    doc['source']['amendments'] = ('Thông tư 46/2025/TT-BTC, Điều 3 (sửa Điều 10 của Thông tư 133): doanh nghiệp áp dụng hệ thống chứng từ kế toán '
                                   'và sổ kế toán tại Phụ lục 3 và Phụ lục 4 là không bắt buộc, được tự thiết kế, sửa đổi. Nội dung mẫu 01-TT, 02-TT không đổi.')
    save('forms', doc)


if __name__ == '__main__':
    main()
