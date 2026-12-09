"""In bảng ánh xạ 123 tài khoản TT133 → loại gốc, loại tài khoản, nhóm chỉ tiêu (markdown), để dán vào tt133.md.
Dùng: python3 -I tt133_chart_table.py <tests/fixtures/circulars/tt133/accounts.json>
Quy tắc ở đây là bản đặc tả viết thành mã: sửa quy tắc ở đây rồi in lại, đừng sửa tay bảng trong tài liệu."""
import json
import sys

acc = json.load(open(sys.argv[1]))['accounts']

ROOT = {'1': 'Asset', '2': 'Asset', '3': 'Liability', '4': 'Equity', '5': 'Income', '6': 'Expense', '7': 'Income', '8': 'Expense', '9': 'Equity'}

# số hiệu tài khoản → (account_type, nhóm chỉ tiêu). Khoá dài thắng khoá ngắn (so theo tiền tố).
# Nhóm viết theo mã số của B01b (dạng đầy đủ, ngắn hạn/dài hạn); B01a và B01-DNNKLT cộng các nhóm B01b tương ứng.
RULES = {
    '111': ('', 'B01b-110'),
    '1111': ('Cash', 'B01b-110'),
    '1112': ('Cash', 'B01b-110'),
    '112': ('', 'B01b-110'),
    '1121': ('Bank', 'B01b-110'),
    '1122': ('Bank', 'B01b-110'),
    '121': ('', 'B01b-121'),
    '128': ('', 'B01b-110 / 123 / 253 / 133 / 214 (theo kỳ hạn và nội dung)'),
    '1281': ('', 'B01b-110 (gốc ≤ 3 tháng) / 123 / 253'),
    '1288': ('', 'B01b-110 / 123 / 253 / 133 / 214 (cho vay)'),
    '131': ('Receivable', 'B01b-131 / 211 (dư Nợ, theo khách hàng); 412 / 422 (dư Có)'),
    '133': ('', 'B01b-151'),
    '1331': ('Tax', 'B01b-151'),
    '1332': ('Tax', 'B01b-151'),
    '136': ('', ''),
    '1361': ('', 'B01b-213'),
    '1368': ('', 'B01b-133 / 214'),
    '1381': ('', 'B01b-134'),
    '1386': ('', 'B01b-133 / 214'),
    '1388': ('', 'B01b-133 / 214 (dư Nợ); 415 / 424 (dư Có)'),
    '138': ('', ''),
    '141': ('', 'B01b-133 / 214'),
    '151': ('Stock', 'B01b-141'),
    '152': ('Stock', 'B01b-141'),
    '153': ('Stock', 'B01b-141'),
    '154': ('Stock', 'B01b-141'),
    '155': ('Stock', 'B01b-141'),
    '156': ('Stock', 'B01b-141'),
    '157': ('Stock', 'B01b-141'),
    '211': ('', ''),
    '2111': ('Fixed Asset', 'B01b-221'),
    '2112': ('Fixed Asset', 'B01b-221'),
    '2113': ('Fixed Asset', 'B01b-221'),
    '214': ('', ''),
    '2141': ('Accumulated Depreciation', 'B01b-222'),
    '2142': ('Accumulated Depreciation', 'B01b-222'),
    '2143': ('Accumulated Depreciation', 'B01b-222'),
    '2147': ('Accumulated Depreciation', 'B01b-232'),
    '217': ('Fixed Asset', 'B01b-231'),
    '228': ('', ''),
    '2281': ('', 'B01b-251'),
    '2288': ('', 'B01b-251'),
    '229': ('', ''),
    '2291': ('', 'B01b-122'),
    '2292': ('', 'B01b-252'),
    '2293': ('', 'B01b-135 / 215'),
    '2294': ('', 'B01b-142'),
    '241': ('', ''),
    '2411': ('Capital Work in Progress', 'B01b-240'),
    '2412': ('Capital Work in Progress', 'B01b-240'),
    '2413': ('', 'B01b-240'),
    '242': ('', 'B01b-152 / 260 (theo thời gian còn lại)'),
    '331': ('Payable', 'B01b-411 / 421 (dư Có, theo người bán); 132 / 212 (dư Nợ)'),
    '333': ('', ''),
    '3331': ('', 'B01b-413 (dư Có); 152 / 260 (dư Nợ)'),
    '33311': ('Tax', 'B01b-413 (dư Có); 152 / 260 (dư Nợ)'),
    '33312': ('Tax', 'B01b-413 (dư Có); 152 / 260 (dư Nợ)'),
    '3332': ('Tax', 'B01b-413 / 152 / 260'),
    '3333': ('Tax', 'B01b-413 / 152 / 260'),
    '3334': ('', 'B01b-413 / 152 / 260'),
    '3335': ('Tax', 'B01b-413 / 152 / 260'),
    '3336': ('', 'B01b-413 / 152 / 260'),
    '3337': ('', 'B01b-413 / 152 / 260'),
    '3338': ('', ''),
    '33381': ('Tax', 'B01b-413 / 152 / 260'),
    '33382': ('', 'B01b-413 / 152 / 260'),
    '3339': ('', 'B01b-413 / 152 / 260'),
    '334': ('', 'B01b-414 (dư Có); 133 / 214 (dư Nợ)'),
    '335': ('', 'B01b-415 / 424'),
    '336': ('', ''),
    '3361': ('', 'B01b-423'),
    '3368': ('', 'B01b-415 / 424'),
    '338': ('', ''),
    '3381': ('', 'B01b-415 / 424'),
    '3382': ('', 'B01b-415 / 424'),
    '3383': ('', 'B01b-415 / 424'),
    '3384': ('', 'B01b-415 / 424'),
    '3385': ('', 'B01b-415 / 424'),
    '3386': ('', 'B01b-415 / 424'),
    '3387': ('', 'B01b-415 / 424'),
    '3388': ('', 'B01b-415 / 424 (xung đột C1: loại Temporary)'),
    '341': ('', ''),
    '3411': ('', 'B01b-416 / 425'),
    '3412': ('', 'B01b-416 / 425'),
    '352': ('', ''),
    '3521': ('', 'B01b-417 / 426'),
    '3522': ('', 'B01b-417 / 426'),
    '3524': ('', 'B01b-417 / 426'),
    '353': ('', ''),
    '3531': ('', 'B01b-418'),
    '3532': ('', 'B01b-418'),
    '3533': ('', 'B01b-418'),
    '3534': ('', 'B01b-418'),
    '356': ('', ''),
    '3561': ('', 'B01b-427'),
    '3562': ('', 'B01b-427'),
    '411': ('', ''),
    '4111': ('Equity', 'B01b-511 (hoặc 425 nếu là cổ phiếu ưu đãi phân loại nợ phải trả)'),
    '4112': ('Equity', 'B01b-512'),
    '4118': ('Equity', 'B01b-513'),
    '413': ('Equity', 'B01b-515'),
    '418': ('Equity', 'B01b-516'),
    '419': ('Equity', 'B01b-514 (số âm)'),
    '421': ('', ''),
    '4211': ('Equity', 'B01b-517'),
    '4212': ('Equity', 'B01b-517'),
    '511': ('', ''),
    '5111': ('Income Account', 'B02-01 (và 02 theo số phát sinh Nợ)'),
    '5112': ('Income Account', 'B02-01 (và 02)'),
    '5113': ('Income Account', 'B02-01 (và 02)'),
    '5118': ('Income Account', 'B02-01 (và 02)'),
    '515': ('Income Account', 'B02-21'),
    '611': ('', 'không có chỉ tiêu riêng (kết chuyển sang 632 theo Điều 60)'),
    '631': ('', 'không có chỉ tiêu riêng (kết chuyển sang 632 theo Điều 61)'),
    '632': ('Cost of Goods Sold', 'B02-11 (xung đột C2)'),
    '635': ('', 'B02-22 (23 là phần chi phí lãi vay)'),
    '642': ('', ''),
    '6421': ('', 'B02-24'),
    '6422': ('', 'B02-24 (xung đột C3: loại Depreciation)'),
    '711': ('Income Account', 'B02-31'),
    '811': ('', 'B02-32'),
    '821': ('', 'B02-51'),
    '911': ('', 'không có (ngoài các chỉ tiêu; như TT99, miễn kiểm "chưa gán nhóm")'),
}

def rule(number: str):
    return RULES.get(number, ('', '?'))

print('| Số hiệu | Tên (đúng chữ phụ lục 1) | Cấp | Loại gốc | account_type | Nhóm chỉ tiêu |')
print('| --- | --- | --- | --- | --- | --- |')
unknown = []
for a in acc:
    t, g = rule(a['number'])
    if a['number'] not in RULES:
        unknown.append(a['number'])
    isgroup = any(b.get('parent') == a['number'] for b in acc)
    print(f"| {a['number']} | {a['name']} | {a['level']}{' (nhóm)' if isgroup else ''} | {ROOT[a['number'][0]]} | {t or '—'} | {g or '—'} |")
if unknown:
    print('THIẾU QUY TẮC:', unknown, file=sys.stderr)
    sys.exit(1)
