"""Bảng quy tắc dùng chung của các tập lệnh sinh (tt133_gen_chart.py, tt133_gen_templates.py): loại tài khoản và nhóm báo cáo của từng
tài khoản Thông tư 133, danh sách nhóm. Nhóm tên `TT133-<mã> <tên>`; mã theo B01b-DNN (dạng chi tiết, có ngắn hạn và dài hạn) cho báo cáo tình
hình tài chính, `B02-<mã>` cho báo cáo kết quả. Quyết định của điều phối ngày 2026-12-09 (tt133.md mục 4.4): C1 loại Temporary gán 3388; C2 632 mang
Cost of Goods Sold, không thêm 6321, 6322; C3 Depreciation gán 6422; C4 không có Round Off; C5 tài khoản chi tiết doanh nghiệp tự mở, gán nhóm."""

# (mã, tên, loại gốc) — thứ tự là thứ tự trong tt133-categories.ts
CATEGORIES = [
    ('110', 'Tiền và các khoản tương đương tiền', 'asset'),
    ('121', 'Chứng khoán kinh doanh', 'asset'),
    ('122', 'Dự phòng giảm giá chứng khoán kinh doanh', 'asset'),
    ('123', 'Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn', 'asset'),
    ('131', 'Phải thu của khách hàng', 'asset'),
    ('133', 'Phải thu ngắn hạn khác', 'asset'),
    ('134', 'Tài sản thiếu chờ xử lý', 'asset'),
    ('135', 'Dự phòng phải thu ngắn hạn khó đòi', 'asset'),
    ('141', 'Hàng tồn kho', 'asset'),
    ('142', 'Dự phòng giảm giá hàng tồn kho', 'asset'),
    ('151', 'Thuế GTGT được khấu trừ', 'asset'),
    ('152', 'Tài sản ngắn hạn khác', 'asset'),
    ('213', 'Vốn kinh doanh ở đơn vị trực thuộc', 'asset'),
    ('214', 'Phải thu dài hạn khác', 'asset'),
    ('215', 'Dự phòng phải thu dài hạn khó đòi', 'asset'),
    ('221', 'Tài sản cố định, nguyên giá', 'asset'),
    ('222', 'Tài sản cố định, giá trị hao mòn lũy kế', 'asset'),
    ('231', 'Bất động sản đầu tư, nguyên giá', 'asset'),
    ('232', 'Bất động sản đầu tư, giá trị hao mòn lũy kế', 'asset'),
    ('240', 'Xây dựng cơ bản dở dang', 'asset'),
    ('251', 'Đầu tư góp vốn vào đơn vị khác', 'asset'),
    ('252', 'Dự phòng tổn thất đầu tư vào đơn vị khác', 'asset'),
    ('253', 'Đầu tư nắm giữ đến ngày đáo hạn dài hạn', 'asset'),
    ('260', 'Tài sản dài hạn khác', 'asset'),
    ('411', 'Phải trả người bán', 'liability'),
    ('413', 'Thuế và các khoản phải nộp Nhà nước', 'liability'),
    ('414', 'Phải trả người lao động', 'liability'),
    ('415', 'Phải trả ngắn hạn khác', 'liability'),
    ('416', 'Vay và nợ thuê tài chính ngắn hạn', 'liability'),
    ('417', 'Dự phòng phải trả ngắn hạn', 'liability'),
    ('418', 'Quỹ khen thưởng, phúc lợi', 'liability'),
    ('423', 'Phải trả nội bộ về vốn kinh doanh', 'liability'),
    ('424', 'Phải trả dài hạn khác', 'liability'),
    ('425', 'Vay và nợ thuê tài chính dài hạn', 'liability'),
    ('426', 'Dự phòng phải trả dài hạn', 'liability'),
    ('427', 'Quỹ phát triển khoa học và công nghệ', 'liability'),
    ('511', 'Vốn góp của chủ sở hữu', 'equity'),
    ('512', 'Thặng dư vốn cổ phần', 'equity'),
    ('513', 'Vốn khác của chủ sở hữu', 'equity'),
    ('514', 'Cổ phiếu quỹ', 'equity'),
    ('515', 'Chênh lệch tỷ giá hối đoái', 'equity'),
    ('516', 'Các quỹ thuộc vốn chủ sở hữu', 'equity'),
    ('517a', 'Lợi nhuận sau thuế chưa phân phối năm trước', 'equity'),
    ('517b', 'Lợi nhuận sau thuế chưa phân phối năm nay', 'equity'),
    ('B02-01', 'Doanh thu bán hàng và cung cấp dịch vụ', 'income'),
    ('B02-11', 'Giá vốn hàng bán', 'expense'),
    ('B02-21', 'Doanh thu hoạt động tài chính', 'income'),
    ('B02-22', 'Chi phí tài chính', 'expense'),
    ('B02-23', 'Chi phí lãi vay', 'expense'),
    ('B02-24', 'Chi phí quản lý kinh doanh', 'expense'),
    ('B02-31', 'Thu nhập khác', 'income'),
    ('B02-32', 'Chi phí khác', 'expense'),
    ('B02-51', 'Chi phí thuế thu nhập doanh nghiệp', 'expense'),
    # Nhóm cho tài khoản chi tiết doanh nghiệp tự mở (Điều 10), để B03 tách đúng hoạt động (như B03DT, B03TC, B03LV của TT99).
    ('B03DT', 'Phải thu, phải trả hoạt động đầu tư', 'asset'),
    ('B03TC', 'Phải thu, phải trả hoạt động tài chính', 'asset'),
    ('B03LV', 'Lãi vay phải trả', 'liability'),
]
NAME_OF = {code: name for code, name, _ in CATEGORIES}


def category_name(code: str) -> str:
    return f'TT133-{code} {NAME_OF[code]}'


CATEGORY_OF = {}


def _put(code, numbers):
    for n in numbers:
        CATEGORY_OF[n] = code


_put('110', ['1111', '1112', '1121', '1122'])
_put('121', ['121'])
_put('123', ['1281', '1288'])
_put('213', ['1361'])
_put('133', ['1368', '1386', '1388', '141'])
_put('134', ['1381'])
_put('141', ['151', '152', '153', '154', '155', '156', '157'])
_put('151', ['1331', '1332'])
_put('221', ['2111', '2112', '2113'])
_put('222', ['2141', '2142', '2143'])
_put('232', ['2147'])
_put('231', ['217'])
_put('251', ['2281', '2288'])
_put('122', ['2291'])
_put('252', ['2292'])
_put('135', ['2293'])
_put('142', ['2294'])
_put('240', ['2411', '2412', '2413'])
_put('152', ['242'])
_put('131', ['131'])
_put('411', ['331'])
_put('413', ['33311', '33312', '3332', '3333', '3334', '3335', '3336', '3337', '33381', '33382', '3339'])
_put('414', ['334'])
_put('415', ['335', '3368', '3381', '3382', '3383', '3384', '3385', '3386', '3387', '3388'])
_put('423', ['3361'])
_put('416', ['3411', '3412'])
_put('417', ['3521', '3522', '3524'])
_put('418', ['3531', '3532', '3533', '3534'])
_put('427', ['3561', '3562'])
_put('511', ['4111'])
_put('512', ['4112'])
_put('513', ['4118'])
_put('515', ['413'])
_put('516', ['418'])
_put('514', ['419'])
_put('517a', ['4211'])
_put('517b', ['4212'])
_put('B02-01', ['5111', '5112', '5113', '5118'])
_put('B02-21', ['515'])
_put('B02-11', ['632'])
_put('B02-22', ['635'])
_put('B02-24', ['6421', '6422'])
_put('B02-31', ['711'])
_put('B02-32', ['811'])
_put('B02-51', ['821'])

# Loại tài khoản (ACCOUNT_TYPE_NAMES của constants.ts): đúng tập TT99 đã gán cho các tài khoản có trong 133, cộng các quyết định C1 đến C3.
TYPE_OF = {}
for n in ['1111', '1112']:
    TYPE_OF[n] = 'Cash'
for n in ['1121', '1122']:
    TYPE_OF[n] = 'Bank'
TYPE_OF['131'] = 'Receivable'
TYPE_OF['331'] = 'Payable'
for n in ['151', '152', '153', '154', '155', '156', '157']:
    TYPE_OF[n] = 'Stock'
for n in ['2111', '2112', '2113', '217']:
    TYPE_OF[n] = 'Fixed Asset'
for n in ['2141', '2142', '2143', '2147']:
    TYPE_OF[n] = 'Accumulated Depreciation'
for n in ['2411', '2412']:
    TYPE_OF[n] = 'Capital Work in Progress'
for n in ['1331', '1332', '33311', '33312', '3332', '3333', '3335', '33381']:
    TYPE_OF[n] = 'Tax'
for n in ['4111', '4112', '4118', '413', '418', '419', '4211', '4212']:
    TYPE_OF[n] = 'Equity'
for n in ['5111', '5112', '5113', '5118', '515', '711']:
    TYPE_OF[n] = 'Income Account'
TYPE_OF['632'] = 'Cost of Goods Sold'  # C2
TYPE_OF['6422'] = 'Depreciation'  # C3
TYPE_OF['3388'] = 'Temporary'  # C1
