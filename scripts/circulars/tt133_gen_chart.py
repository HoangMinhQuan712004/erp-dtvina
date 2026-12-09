"""Sinh server/accounting/charts/vn_tt133_2016.json (+ .defaults.json, .taxes.json) từ tests/fixtures/circulars/tt133/accounts.json.
Không gõ tay: sửa quy tắc ở đây rồi chạy lại. Dùng: python3 -I scripts/circulars/tt133_gen_chart.py   (chạy ở gốc dự án).
Cây: năm nút gốc, tài khoản đúng số hiệu, tên, cấp, cha, thứ tự của Phụ lục 1 (Công báo 1103 + 1104); không thêm tài khoản nào (đặc tả
docs/design/accounting-fields/tt133.md mục 4, quyết định C1 đến C8 của điều phối ngày 2026-12-09)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from tt133_categories import CATEGORY_OF, TYPE_OF, category_name  # noqa: E402

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FIX = os.path.join(ROOT_DIR, 'tests/fixtures/circulars/tt133/accounts.json')
OUT = os.path.join(ROOT_DIR, 'server/accounting/charts')

fixture = json.load(open(FIX, encoding='utf8'))
accounts = fixture['accounts']
side_of = {r['number']: r['side'] for r in fixture['balanceMustBe']['rows']}

# Năm nút gốc: tên theo cách thông tư gọi loại tài khoản (Phụ lục 1 chia tám loại; sổ chỉ có năm loại gốc nên gộp).
ROOTS = [
    ('Tài sản', 'Asset', '12'),
    ('Nợ phải trả', 'Liability', '3'),
    ('Vốn chủ sở hữu', 'Equity', '49'),
    ('Doanh thu và thu nhập khác', 'Income', '57'),
    ('Chi phí', 'Expense', '68'),
]
root_of = {}
for name, root_type, digits in ROOTS:
    for d in digits:
        root_of[d] = name

children = {}
for a in accounts:
    children.setdefault(a['parent'], []).append(a)


def node(a):
    n = {'account_number': a['number']}
    t = TYPE_OF.get(a['number'])
    if t:
        n['account_type'] = t
    c = CATEGORY_OF.get(a['number'])
    if c:
        n['account_category'] = category_name(c)
    if a['number'] in side_of:
        n['balance_must_be'] = 'Debit' if side_of[a['number']] == 'debit' else 'Credit'
    for kid in children.get(a['number'], []):
        n[kid['name']] = node(kid)
    return n


tree = {}
for name, root_type, _ in ROOTS:
    tree[name] = {'root_type': root_type}
for a in children[None]:
    tree[root_of[a['number'][0]]][a['name']] = node(a)

chart = {'country_code': 'vn', 'name': 'Việt Nam - Thông tư 133/2016', 'tree': tree}
json.dump(chart, open(os.path.join(OUT, 'vn_tt133_2016.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=4)
open(os.path.join(OUT, 'vn_tt133_2016.json'), 'a').write('\n')

# Tài khoản mặc định (đặc tả mục 5.1 và các quyết định của điều phối): mỗi dòng nêu căn cứ trong tt133.md.
defaults = {
    'default_receivable_account': '131',
    'default_payable_account': '331',
    'default_cash_account': '1111',
    'default_bank_account': '1121',
    'default_income_account': '5111',
    'round_off_account': '811',
    'write_off_account': '811',
    'bank_charges_account': '6422',
    'default_discount_account': '635',
    'default_advance_received_account': '131',
    'default_advance_paid_account': '331',
    'exchange_gain_account': '515',
    'exchange_loss_account': '635',
    'unrealized_exchange_gain_loss_account': '413',
    'default_deferred_revenue_account': '3387',
    'default_deferred_expense_account': '242',
    'default_expense_account': '632',
    'stock_adjustment_account': '632',
    'default_inventory_account': '156',
    'accumulated_depreciation_account': '2141',
    'depreciation_expense_account': '6422',
    'capital_work_in_progress_account': '2411',
}
json.dump(defaults, open(os.path.join(OUT, 'vn_tt133_2016.defaults.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=2)
open(os.path.join(OUT, 'vn_tt133_2016.defaults.json'), 'a').write('\n')

# Mẫu thuế: giữ nguyên cấu trúc của TT99 (thuế GTGT là quy định thuế, không phải của thông tư kế toán); chỉ dùng 33311 và 1331, có trong 133.
taxes = open(os.path.join(OUT, 'vn_tt99_2025.taxes.json'), encoding='utf8').read()
taxes = taxes.replace('Thông tư 99/2025', 'Thông tư 133/2016')
open(os.path.join(OUT, 'vn_tt133_2016.taxes.json'), 'w', encoding='utf8').write(taxes)
print('ok', sum(1 for _ in accounts), 'tài khoản')
