"""Thêm `balanceMustBe` vào tests/fixtures/circulars/tt133/accounts.json: tài khoản mà phần "Kết cấu và nội dung phản ánh" của Thông tư 133
chỉ ghi số dư MỘT bên (không có câu "có thể có số dư bên ..."). Chữ lấy từ lớp chữ của các tệp PDF Công báo (15577, 15579), đã pdftotext.
Dùng: python3 -I tt133_balance_must_be.py <thư mục có 15577.txt 15579.txt> <accounts.json>
Mỗi dòng: số hiệu, bên, tài khoản cha (cấp 1), nguồn (số Công báo, trang in), câu trích. Chạy lại cho kết quả như nhau."""
import json
import re
import sys

folder, target = sys.argv[1], sys.argv[2]

# (số hiệu cấp 1 của Điều, bên, chữ đúng của thông tư, các tài khoản lá/chi tiết nhận bên đó)
RULES = [
    ('111', 'debit', 'Số dư bên Nợ: Các khoản tiền Việt Nam, ngoại tệ còn tồn quỹ tiền mặt tại thời điểm báo cáo.', ['1111', '1112']),
    ('112', 'debit', 'Số dư bên Nợ: Số tiền Việt Nam, ngoại tệ hiện còn gửi tại ngân hàng tại thời điểm báo cáo.', ['1121', '1122']),
    ('121', 'debit', 'Số dư bên Nợ: Giá trị chứng khoán kinh doanh tại thời điểm báo cáo.', ['121']),
    ('128', 'debit', 'Số dư bên Nợ: Giá trị các khoản đầu tư nắm giữ đến ngày đáo hạn hiện có tại thời điểm báo cáo.', ['1281', '1288']),
    ('133', 'debit', 'Số dư bên Nợ: Số thuế GTGT đầu vào còn được khấu trừ, số thuế GTGT đầu vào được hoàn', ['1331', '1332']),
    ('136', 'debit', 'Số dư bên Nợ: Số nợ còn phải thu ở các đơn vị nội bộ.', ['1361', '1368']),
    ('141', 'debit', 'Số dư bên Nợ: Số tạm ứng chưa thanh toán.', ['141']),
    ('151', 'debit', 'Số dư bên Nợ: Trị giá hàng hóa, vật tư đã mua nhưng còn đang đi đường (chưa về nhập kho doanh nghiệp).', ['151']),
    ('152', 'debit', 'Số dư bên Nợ: Trị giá thực tế của nguyên liệu, vật liệu tồn kho cuối kỳ.', ['152']),
    ('153', 'debit', 'Số dư bên Nợ: Trị giá thực tế của công cụ, dụng cụ tồn kho cuối kỳ.', ['153']),
    ('154', 'debit', 'Số dư bên Nợ: Chi phí sản xuất, kinh doanh còn dở dang cuối kỳ.', ['154']),
    ('155', 'debit', 'Số dư bên Nợ: Trị giá thực tế của thành phẩm tồn kho cuối kỳ.', ['155']),
    ('156', 'debit', 'Số dư bên Nợ: Giá gốc của hàng hóa tồn kho.', ['156']),
    ('157', 'debit', 'Số dư bên Nợ: Trị giá hàng hóa, thành phẩm đã gửi đi, dịch vụ đã cung cấp chưa được xác', ['157']),
    ('211', 'debit', 'Số dư bên Nợ: Nguyên giá TSCĐ hiện có cuối kỳ ở doanh nghiệp.', ['2111', '2112', '2113']),
    ('217', 'debit', 'Số dư bên Nợ: Nguyên giá BĐSĐT hiện có cuối kỳ.', ['217']),
    ('228', 'debit', 'Số dư bên Nợ: Số vốn góp liên doanh vào cơ sở kinh doanh đồng kiểm soát hiện còn cuối', ['2281', '2288']),
    ('241', 'debit', 'Số dư Nợ: - Chi phí dự án đầu tư xây dựng và sửa chữa lớn TSCĐ, BĐSĐT dở dang;', ['2411', '2412', '2413']),
    ('242', 'debit', 'Số dư bên Nợ: Các khoản chi phí trả trước chưa tính vào chi phí sản xuất, kinh doanh trong kỳ.', ['242']),
    ('419', 'debit', 'Số dư bên Nợ: Trị giá thực tế cổ phiếu quỹ hiện đang do công ty nắm giữ.', ['419']),
    ('214', 'credit', 'Số dư bên Có: Giá trị hao mòn luỹ kế của TSCĐ, BĐSĐT hiện có cuối kỳ ở doanh nghiệp.', ['2141', '2142', '2143', '2147']),
    ('229', 'credit', 'Số dư bên Có: Số dự phòng tổn thất tài sản hiện có cuối kỳ.', ['2291', '2292', '2293', '2294']),
    ('335', 'credit', 'Số dư bên Có: Chi phí phải trả đã tính vào chi phí sản xuất, kinh doanh nhưng thực tế chưa phát sinh.', ['335']),
    ('336', 'credit', 'Số dư bên Có: Số tiền còn phải trả, phải nộp cho doanh nghiệp và các đơn vị trong nội bộ doanh nghiệp.', ['3361', '3368']),
    ('341', 'credit', 'Số dư bên Có: Số dư vay, nợ thuê tài chính chưa đến hạn trả.', ['3411', '3412']),
    ('352', 'credit', 'Số dư bên Có: Phản ánh số dự phòng phải trả hiện có cuối kỳ.', ['3521', '3522', '3524']),
    ('353', 'credit', 'Số dư bên Có: Số quỹ khen thưởng, quỹ phúc lợi hiện còn của doanh nghiệp.', ['3531', '3532', '3533', '3534']),
    ('356', 'credit', 'Số dư bên Có: Số quỹ phát triển khoa học và công nghệ hiện còn của doanh nghiệp.', ['3561', '3562']),
    ('411', 'credit', 'Số dư bên Có: Vốn đầu tư của chủ sở hữu hiện có của doanh nghiệp. (4112 ghi "có thể có số dư Có hoặc số dư Nợ" nên không vào đây)', ['4111', '4118']),
    ('418', 'credit', 'Số dư bên Có: Số quỹ thuộc vốn chủ sở hữu hiện có.', ['418']),
]

# Trang in của câu trích: tìm câu (bỏ xuống dòng) trong lớp chữ, lấy số trang ở đầu hoặc cuối trang (CÔNG BÁO/Số ... /Ngày ...).
def squash(t):
    return re.sub(r'\s+', ' ', t)

PAGE_TEXT = []
for name in ('15577', '15579'):
    for page in open(f'{folder}/{name}.txt', encoding='utf8').read().split('\f'):
        head = re.search(r'CÔNG BÁO/Số (\d+ \+ \d+)/Ngày 12-10-2016', page)
        number = re.search(r'(?:^|\n)\s*(\d+)\s+CÔNG BÁO/Số', page) or re.search(r'CÔNG BÁO/Số \d+ \+ \d+/Ngày 12-10-2016\s+(\d+)', page)
        PAGE_TEXT.append((squash(page), head.group(1) if head else None, int(number.group(1)) if number else None))

def where_of(article, text):
    phrase = squash(text.split(':', 1)[1]).strip().split(' (')[0][:42]
    start = 'Điều ' 
    for body, issue, printed in PAGE_TEXT:
        if phrase in body:
            return issue, printed
    return None

data = json.load(open(target, encoding='utf8'))
rows = []
for article, side, text, numbers in RULES:
    where = where_of(article, text)
    source = (f'Công báo số {where[0]}, tr. {where[1]}' if where and where[0] else 'Công báo (xem tệp)')
    for number in numbers:
        rows.append({
            'number': number,
            'side': side,
            'parentAccount': article,
            'source': source,
            'text': f'Tài khoản {article}: {text}',
        })
data['balanceMustBe'] = {
    'note': 'Tài khoản mà phần "Kết cấu và nội dung phản ánh" của thông tư chỉ ghi số dư một bên (không có câu "có thể có số dư bên ..."). Tài khoản có câu đó (131, 138, 331, 333, 334, 338, 421, 4112) KHÔNG nằm ở đây. Tài khoản 413 và các tài khoản doanh thu, chi phí, 911 "không có số dư" cuối kỳ: không đặt bên bắt buộc (giữa kỳ vẫn có số phát sinh hai bên).',
    'rows': rows,
}
json.dump(data, open(target, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
open(target, 'a').write('\n')
print(len(rows), 'dòng')
