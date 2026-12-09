"""F01-DNN (Bang can doi tai khoan, with the guidance of Dieu 83) and forms.json (01-TT Phieu thu, 02-TT Phieu chi, with their Phu luc 3 guidance).

usage: python3 -I tt133_misc.py <full.txt> <out dir>
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tt133_common import PAGE_HEADER, SOURCE_DOCS, die, read_lines, write_json

lines = [l for l in read_lines(sys.argv[1]) if not PAGE_HEADER.match(l)]
out_dir = sys.argv[2]


def find(prefix, start=0):
    for i in range(start, len(lines)):
        if lines[i].strip().startswith(prefix) or (prefix.startswith('Mẫu số') and lines[i].rstrip().endswith(prefix)):
            return i
    die('not found: ' + prefix)


def paragraphs(a, b):
    out = []
    for raw in lines[a:b]:
        x = raw.strip()
        if not x:
            continue
        if out and not re.search(r'[.;:]$', out[-1]) and not re.match(r'^[-+] |^\d+\. ', x):
            out[-1] += ' ' + x
        else:
            out.append(x)
    return out


# F01-DNN
a = find('Điều 83. Nội dung và phương pháp lập Bảng')
b = find('CHƯƠNG IV', a)
guide = paragraphs(a + 2, b)
f01 = {
    'form': 'F01-DNN',
    'title': 'BẢNG CÂN ĐỐI TÀI KHOẢN',
    'subtitle': None,
    'formLine': 'Mẫu số F01 - DNN',
    'issuedLine': 'Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính',
    'source': {'documents': [dict(SOURCE_DOCS[0], pages='Phụ lục 2 (mẫu); Điều 83 (hướng dẫn lập)')], 'verifiedAgainst': None},
    'columns': ['Số hiệu tài khoản', 'Tên tài khoản', 'Số dư đầu kỳ Nợ', 'Số dư đầu kỳ Có', 'Số phát sinh trong kỳ Nợ', 'Số phát sinh trong kỳ Có', 'Số dư cuối kỳ Nợ', 'Số dư cuối kỳ Có'],
    'columnLetters': ['A', 'B', '1', '2', '3', '4', '5', '6'],
    'rows': [],
    'totalRow': 'Tổng cộng',
    'note': 'Mẫu F01-DNN là bảng để trống: các dòng là tài khoản của đơn vị (Điều 83: tất cả tài khoản cấp 1 đơn vị đang dùng và một số tài khoản cấp 2 cần phân tích), không có chỉ tiêu cố định.',
    'notes': ['Đối với trường hợp thuê dịch vụ làm kế toán, làm kế toán trưởng thì phải ghi rõ số Giấy chứng nhận đăng ký hành nghề dịch vụ kế toán, tên đơn vị cung cấp dịch vụ kế toán.'],
    'guide': {'article': 'Điều 83', 'paragraphs': guide},
}
write_json(os.path.join(out_dir, 'f01-dnn.json'), f01)

# 01-TT and 02-TT guidance (Phu luc 3)
g1 = find('PHIẾU THU', find('Mẫu số 09-TT'))
g2 = find('PHIẾU CHI', g1)
g3 = find('GIẤY ĐỀ NGHỊ TẠM ỨNG', g2)
forms = [
    {
        'form': '01-TT',
        'title': 'PHIẾU THU',
        'formLine': 'Mẫu số 01 - TT',
        'issuedLine': 'Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính',
        'topLeft': ['Đơn vị:', 'Địa chỉ:'],
        'fields': [
            'Quyển số:', 'Ngày... tháng... năm...', 'Số:', 'Nợ:', 'Có:',
            'Họ và tên người nộp tiền:', 'Địa chỉ:', 'Lý do nộp:', 'Số tiền:', '(Viết bằng chữ):',
            'Kèm theo:', 'Chứng từ gốc:',
        ],
        'signatures': [
            {'title': 'Giám đốc', 'hint': '(Ký, họ tên, đóng dấu)'},
            {'title': 'Kế toán trưởng', 'hint': '(Ký, họ tên)'},
            {'title': 'Người nộp tiền', 'hint': '(Ký, họ tên)'},
            {'title': 'Người lập phiếu', 'hint': '(Ký, họ tên)'},
            {'title': 'Thủ quỹ', 'hint': '(Ký, họ tên)'},
        ],
        'signedDateLine': 'Ngày... tháng... năm...',
        'receiptLines': ['Đã nhận đủ số tiền (viết bằng chữ):', '+ Tỷ giá ngoại tệ:', '+ Số tiền quy đổi:'],
        'footerLine': '(Liên gửi ra ngoài phải đóng dấu)',
        'guide': {'article': 'Phụ lục 3', 'paragraphs': paragraphs(g1 + 2, g2)},
        'source': {'documents': [dict(SOURCE_DOCS[0], pages='Phụ lục 3 (mẫu); Phụ lục 3, phần giải thích nội dung (hướng dẫn)')], 'verifiedAgainst': None},
    },
    {
        'form': '02-TT',
        'title': 'PHIẾU CHI',
        'formLine': 'Mẫu số 02 - TT',
        'issuedLine': 'Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính',
        'topLeft': ['Đơn vị:', 'Địa chỉ:'],
        'fields': [
            'Quyển số:', 'Ngày... tháng... năm...', 'Số:', 'Nợ:', 'Có:',
            'Họ và tên người nhận tiền:', 'Địa chỉ:', 'Lý do chi:', 'Số tiền:', '(Viết bằng chữ):',
            'Kèm theo:', 'Chứng từ gốc:',
        ],
        'signatures': [
            {'title': 'Giám đốc', 'hint': '(Ký, họ tên, đóng dấu)'},
            {'title': 'Kế toán trưởng', 'hint': '(Ký, họ tên)'},
            {'title': 'Thủ quỹ', 'hint': '(Ký, họ tên)'},
            {'title': 'Người lập phiếu', 'hint': '(Ký, họ tên)'},
            {'title': 'Người nhận tiền', 'hint': '(Ký, họ tên)'},
        ],
        'signedDateLine': 'Ngày... tháng... năm...',
        'receiptLines': ['Đã nhận đủ số tiền (viết bằng chữ):', '+ Tỷ giá ngoại tệ:', '+ Số tiền quy đổi:'],
        'footerLine': '(Liên gửi ra ngoài phải đóng dấu)',
        'guide': {'article': 'Phụ lục 3', 'paragraphs': paragraphs(g2 + 2, g3)},
        'source': {'documents': [dict(SOURCE_DOCS[0], pages='Phụ lục 3 (mẫu); Phụ lục 3, phần giải thích nội dung (hướng dẫn)')], 'verifiedAgainst': None},
    },
]
write_json(os.path.join(out_dir, 'forms.json'), {
    'source': {'documents': [dict(SOURCE_DOCS[0], pages='Phụ lục 3')], 'verifiedAgainst': None},
    'forms': forms,
})
print('f01 guide paragraphs', len(guide), '| 01-TT', len(forms[0]['guide']['paragraphs']), '| 02-TT', len(forms[1]['guide']['paragraphs']))
