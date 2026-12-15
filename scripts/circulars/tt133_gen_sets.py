"""Sinh server/accounting/financial/tt133-sets-templates.ts: ba mẫu của Thông tư 133 mà bộ B01a/B01b/B02/B03 chưa có
(B01-DNNKLT, B01-DNSN, B02-DNSN; docs/design/accounting-fields/bctc-bo-sung.md 2.1 đến 2.3).

Tên dòng, mã số, thứ tự và công thức của dòng tổng lấy từ tệp mẫu (tests/fixtures/circulars/tt133/*.json). Nguồn số liệu của dòng lấy từ
chính các dòng đã có của B01a-DNN và B02-DNN (cùng nhóm báo cáo, cùng nguồn `fs.*`), vì hướng dẫn lập của các mẫu mới trỏ về các chỉ tiêu
đó ("howToSameAs") hoặc nêu cùng tài khoản. Cần tệp JSON của các khuôn đã có: chạy trước
    npx tsx <tập lệnh xuất TT133_TEMPLATES ra JSON> $DUMP
và truyền đường dẫn qua biến môi trường DUMP. Chạy ở gốc dự án: DUMP=... python3 -I scripts/circulars/tt133_gen_sets.py.
Dòng ẩn (tên `h_...`, `check_balance`) là dòng tính; lý do nằm trong HIDDEN_ROWS của scripts/circulars/tt99-compare.mjs."""
import json
import os
import re

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FIX = os.path.join(ROOT_DIR, 'tests/fixtures/circulars/tt133')
OUT = os.path.join(ROOT_DIR, 'server/accounting/financial/tt133-sets-templates.ts')
BASE = json.load(open(os.environ['DUMP'], encoding='utf8'))


def load(name):
    return json.load(open(os.path.join(FIX, name), encoding='utf8'))


def base_rows(key):
    return {r['referenceCode']: r for r in next(t for t in BASE if t['key'] == key)['rows']}


B01A = base_rows('B01a')
B02 = base_rows('B02')


def level_of(name):
    """Mức thụt dòng theo số thứ tự đầu dòng của mẫu (như tt133_gen_templates.py)."""
    if re.match(r'^[A-D]\.\s', name) or name.startswith('TỔNG CỘNG'):
        return 0
    if re.match(r'^[IVX]+\.\s', name):
        return 1
    if re.match(r'^\d+\.\s', name):
        return 2
    if name.startswith('-'):
        return 3
    return 0


def is_bold(name):
    return bool(re.match(r'^([A-D]|[IVX]+)\.\s', name) or name.startswith('TỔNG CỘNG'))


def printed_formula(code, fx_row, fallback_row=None):
    """Công thức in trên mẫu ("200 = 110 + 120") hoặc câu "Mã số 200 = ..." trong hướng dẫn lập → 'ms_110+ms_120'."""
    for r in (fx_row, fallback_row):
        if not r:
            continue
        text = r.get('formula')
        if not text and r.get('howTo'):
            m = re.search(r'Mã số ' + re.escape(code) + r'\s*=\s*([^\n]*)', r['howTo'])
            text = f'{code} = {m.group(1).rstrip(".")}' if m else None
        if text:
            rhs = text.split('=', 1)[1].replace('Mã số', '')
            return re.sub(r'\s+', '', re.sub(r'(\d+)', lambda m: f'ms_{m.group(1)}', rhs))
    return None


def visible(code, fx_row, src, formula=None, **kw):
    """Dòng hiện của mẫu: sao nguồn từ dòng đã có `src` (dict) nhưng đổi mã, tên, mức thụt."""
    name = fx_row['name']
    f = fx_row.get('formulaPrinted') or fx_row.get('formula')  # the form prints a total's formula under its name
    shown = f'{name} ({f})' if f and f not in name else name
    r = dict(src) if src else {}
    r.update(
        referenceCode=f'ms_{code}', displayName=shown, indentationLevel=level_of(name), boldText=is_bold(name), italicText=False,
        hiddenCalculation=False, hideWhenEmpty=False,
    )
    r.setdefault('reverseSign', False)
    r.pop('includeInCharts', None)
    if formula is not None:
        r['dataSource'] = 'calculatedAmount'
        r['calculationFormula'] = formula
        r.pop('balanceType', None)
        r['reverseSign'] = False
    r.update(kw)
    return r


def helper(ref, src):
    r = dict(src)
    r.update(referenceCode=ref, displayName='', indentationLevel=0, boldText=False, italicText=False, hiddenCalculation=True, hideWhenEmpty=False)
    r.pop('includeInCharts', None)
    return r


def heading(n, name):
    return dict(referenceCode=f'heading_{n}', displayName=name, indentationLevel=0, dataSource='blankLine', boldText=True, italicText=False,
                hiddenCalculation=False, hideWhenEmpty=False, reverseSign=False)


def check(formula):
    return dict(referenceCode='check_balance', displayName='Chênh lệch kiểm: tổng tài sản trừ tổng nguồn vốn', indentationLevel=0,
                dataSource='calculatedAmount', boldText=False, italicText=False, hiddenCalculation=True, hideWhenEmpty=True, reverseSign=False,
                calculationFormula=formula)


def build(fx, plan, b01a_fx=None):
    """`plan`: mã số → ('src', mã dòng gốc) | ('sum', [mã dòng gốc ...]) | ('f',) công thức in. Dòng tính ẩn cho 'sum' tên h_<mã>_<mã gốc>."""
    rows, n = [], 0
    helpers = []
    for r in fx['rows']:
        if not r['code']:
            n += 1
            rows.append(heading(n, r['name']))
            continue
        code = r['code']
        how = plan.get(code, ('f',))
        if how[0] == 'src':
            rows.append(visible(code, r, how[1]))
        elif how[0] == 'sum':
            parts = []
            for b in how[1]:
                ref = f'h_{code}_{b.split("_")[1]}'
                helpers.append(helper(ref, how[2][b]))
                parts.append(ref)
            rows.append(visible(code, r, None, '+'.join(parts)))
        elif how[0] == 'expr':
            for ref, src in how[2].items():
                helpers.append(helper(ref, src))
            rows.append(visible(code, r, None, how[1]))
        else:
            f = printed_formula(code, r, (b01a_fx or {}).get(code))
            if f is None:
                raise SystemExit(f'chỉ tiêu {code} ({r["name"]}) chưa có nguồn và mẫu không ghi công thức')
            rows.append(visible(code, r, None, f))
    return rows, helpers


def ts_value(v):
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, int):
        return str(v)
    return "'" + v.replace('\\', '\\\\').replace("'", "\\'") + "'"


def main():
    klt, sn1, sn2 = load('b01-dnnklt.json'), load('b01-dnsn.json'), load('b02-dnsn.json')
    b01a_fx = {r['code']: r for r in load('b01a-dnn.json')['rows'] if r['code']}

    # ---- B01-DNNKLT: mỗi chỉ tiêu cùng nguồn với chỉ tiêu cùng tên của B01a-DNN ("howToSameAs": "B01a-DNN"); các chỉ tiêu tổng có
    # hướng dẫn riêng (120, 130, 140, 150) lấy công thức in hoặc số dư tài khoản theo hướng dẫn của chính mẫu KLT.
    same = {'110': '110', '121': '121', '122': '122', '123': '123', '131': '131', '132': '132', '133': '133', '134': '134', '135': '135',
            '160': '170', '171': '181', '172': '182',
            '311': '311', '312': '312', '313': '313', '314': '314', '315': '315', '316': '316', '317': '317', '318': '318', '319': '319',
            '320': '320', '411': '411', '412': '412', '413': '413', '414': '414', '415': '415', '416': '416'}
    plan = {c: ('src', B01A[f'ms_{b}']) for c, b in same.items()}
    plan['140'] = ('src', B01A['ms_141'])  # TK 151 đến 157, không có dự phòng (mẫu KLT không có dòng dự phòng)
    plan['150'] = ('src', dict(B01A['ms_151'], dataSource='accountData', balanceType='closingBalance',
                               calculationFormula=json.dumps(['account_category', 'in', [
                                   json.loads(B01A[f'ms_{b}']['calculationFormula'])[2] for b in ('151', '152', '161', '162')]], ensure_ascii=False, separators=(',', ':'))))
    plan['417'] = ('src', B01A['ms_417'])
    plan['170'] = ('expr', 'ms_171+ms_172', {})  # VII. Tài sản khác = 171 + 172 ("howToSameAs" mục VIII của B01a-DNN, mã khác)
    rows, helpers = build(klt, plan, b01a_fx)
    helpers += [dict(B01A[k]) for k in ('h417a_ad', 'h417a_u', 'h417b_ad', 'h417b_u')]
    helpers.append(check('ms_200-ms_500'))
    t_klt = dict(templateName='TT133 B01-DNNKLT Báo cáo tình hình tài chính', reportType='balanceSheet', columnLayout='asAt',
                 compareDefault='openingOfYear', negativeStyle='parentheses', key='B01KLT', rows=rows + helpers)

    # ---- B01-DNSN: các chỉ tiêu tổng hợp là tổng các dòng của B01a-DNN cùng tài khoản (hướng dẫn lập nêu từng tài khoản).
    def parts(codes):
        return ('sum', [f'ms_{c}' for c in codes], {f'ms_{c}': B01A[f'ms_{c}'] for c in codes})

    plan = {
        '110': ('src', B01A['ms_110']),
        '120': parts(['121', '122', '123', '124']),
        '130': parts(['131', '132', '133', '134', '135', '136']),
        '140': parts(['141', '142']),
        '150': parts(['151', '152', '161', '162']),
        '160': parts(['170', '181', '182']),
        '310': ('src', B01A['ms_311']),
        '320': ('src', B01A['ms_312']),
        '330': ('src', B01A['ms_313']),
        '340': ('src', B01A['ms_314']),
        '350': ('src', B01A['ms_316']),
        '360': parts(['315', '317', '318', '319', '320']),
        '410': parts(['411', '412', '413']),
        '420': ('src', B01A['ms_417']),
        '430': parts(['414', '416']),  # TK 418 trừ TK 419 (hướng dẫn mã 430); TK 413 không có số dư cuối năm, số còn lại là chưa kết chuyển (cảnh báo trên màn)
    }
    rows, helpers = build(sn1, plan)
    helpers += [dict(B01A[k]) for k in ('h417a_ad', 'h417a_u', 'h417b_ad', 'h417b_u')]
    helpers.append(check('ms_200-ms_500'))
    t_sn1 = dict(templateName='TT133 B01-DNSN Báo cáo tình hình tài chính', reportType='balanceSheet', columnLayout='asAt',
                 compareDefault='openingOfYear', negativeStyle='parentheses', key='B01SN', rows=rows + helpers)

    # ---- B02-DNSN
    plan = {
        '01': ('expr', 'h_01_gross-h_01_deduct', {'h_01_gross': B02['ms_01'], 'h_01_deduct': B02['ms_02']}),
        '02': ('src', B02['ms_11']),
        '03': ('src', B02['ms_24']),
        '04': ('expr', 'h_04_fin_income-h_04_fin_cost+h_04_other_income-h_04_other_cost',
               {'h_04_fin_income': B02['ms_21'], 'h_04_fin_cost': B02['ms_22'], 'h_04_other_income': B02['ms_31'], 'h_04_other_cost': B02['ms_32']}),
        '06': ('src', B02['ms_51']),
    }
    rows, helpers = build(sn2, plan)
    t_sn2 = dict(templateName='TT133 B02-DNSN Báo cáo kết quả hoạt động kinh doanh', reportType='profitAndLoss', columnLayout='period',
                 compareDefault='priorYear', negativeStyle='parentheses', key='B02SN', rows=rows + helpers)

    summary = {'B01KLT': ['200', '500'], 'B01SN': ['200', '500'], 'B02SN': ['01', '05', '07']}
    templates = [t_klt, t_sn1, t_sn2]
    for t in templates:
        for r in t['rows']:
            if r['referenceCode'].startswith('ms_') and r['referenceCode'][3:] in summary[t['key']]:
                r['includeInCharts'] = True

    out = [
        '// Sinh bởi scripts/circulars/tt133_gen_sets.py từ tests/fixtures/circulars/tt133/{b01-dnnklt,b01-dnsn,b02-dnsn}.json và các dòng của B01a-DNN, B02-DNN',
        '// (không sửa tay). Tên dòng, mã số, thứ tự và công thức của dòng tổng là chữ của mẫu trong Thông tư 133/2016/TT-BTC.',
        "import type { TemplateSeed } from './template-types.js';",
        '',
        'export const TT133_SET_TEMPLATES: readonly TemplateSeed[] = [',
    ]
    keys = ['referenceCode', 'displayName', 'indentationLevel', 'dataSource', 'boldText', 'italicText', 'hiddenCalculation', 'hideWhenEmpty',
            'reverseSign', 'balanceType', 'calculationFormula', 'includeInCharts']
    for t in templates:
        out.append('  {')
        for k in ['templateName', 'reportType', 'columnLayout', 'compareDefault', 'negativeStyle', 'key']:
            out.append(f'    {k}: {ts_value(t[k])},')
        out.append('    rows: [')
        for r in t['rows']:
            out.append('      {')
            for k in keys:
                if k in r:
                    out.append(f'        {k}: {ts_value(r[k])},')
            out.append('      },')
        out.append('    ],')
        out.append('  },')
    out += ['];', '']
    open(OUT, 'w', encoding='utf8').write('\n'.join(out))
    print('ok', [len(t['rows']) for t in templates])


main()
