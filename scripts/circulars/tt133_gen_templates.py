"""Sinh server/accounting/financial/tt133-categories.ts và tt133-templates.ts từ các tệp mẫu của Thông tư 133
(tests/fixtures/circulars/tt133/b01a-dnn.json, b01b-dnn.json, b02-dnn.json, b03-dnn-direct.json, b03-dnn-indirect.json).
Không gõ tay: tên dòng, mã số, thứ tự và công thức của dòng tổng lấy từ tệp mẫu; chỉ nguồn số liệu của từng chỉ tiêu nằm ở các bảng dưới đây
(mỗi dòng đọc từ `howTo` của chính chỉ tiêu: Điều 81 mục 2). Chạy ở gốc dự án: python3 -I scripts/circulars/tt133_gen_templates.py.
Dòng ẩn (tên bắt đầu bằng `h`, `check_`) là dòng tính, có lý do trong tests (HIDDEN_ROWS) và trong scripts/circulars/tt99-compare.mjs."""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from tt133_categories import CATEGORIES, category_name  # noqa: E402

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FIX = os.path.join(ROOT_DIR, 'tests/fixtures/circulars/tt133')
OUT = os.path.join(ROOT_DIR, 'server/accounting/financial')


def load(name):
    return json.load(open(os.path.join(FIX, name), encoding='utf8'))


def cat(*codes):
    return [category_name(c) for c in codes]


def j(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def src(name, **params):
    return j({'source': f'fs.{name}', 'params': params})


def acc_data(codes):
    names = cat(*codes)
    if len(names) == 1:
        return j(['account_category', '=', names[0]])
    return j(['account_category', 'in', names])


class Row(dict):
    pass


def row(code, name, source, formula=None, *, indent=1, bold=False, italic=False, hidden=False, hide_empty=False, reverse=False, balance=None):
    r = Row(
        referenceCode=code,
        displayName=name,
        indentationLevel=indent,
        dataSource=source,
        boldText=bold,
        italicText=italic,
        hiddenCalculation=hidden,
        hideWhenEmpty=hide_empty,
        reverseSign=reverse,
    )
    if balance:
        r['balanceType'] = balance
    if formula is not None:
        r['calculationFormula'] = formula
    return r


def level_of(name):
    """Mức thụt dòng theo số thứ tự đầu dòng của mẫu: A./B./C./D. và dòng tổng = 0, I./II. = 1, 1./2. = 2, '-' = 3."""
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


def printed_formula(r):
    """`100 = 110 + 120` hoặc câu "Mã số 100 = Mã số 110 + ..." trong hướng dẫn lập → 'ms_110+ms_120'; None nếu mẫu không ghi."""
    text = r.get('formula')
    if not text and r.get('howTo'):
        m = re.search(r'Mã số ' + re.escape(r['code']) + r'\s*=\s*([^\n]*)', r['howTo'])
        text = f"{r['code']} = {m.group(1).rstrip('.')}" if m else None
    if not text:
        return None
    rhs = text.split('=', 1)[1]
    rhs = rhs.replace('Mã số', '')
    out = re.sub(r'(\d+)', lambda m: f'ms_{m.group(1)}', rhs)
    return re.sub(r'\s+', '', out)


def printed_name(r):
    """Tên in trên mẫu: mẫu TT133 in công thức của dòng tổng ngay dưới tên, fixture tách nó ra `formula` (khoảng trắng đúng bản in ở
    `formulaPrinted` nếu khác), nên tên hiện = tên + " (" + công thức + ")"."""
    f = r.get('formulaPrinted') or r.get('formula')
    return f"{r['name']} ({f})" if f and f not in r['name'] else r['name']


def build_form(fx, data, *, bold_total=None, extra_hidden_after=None):
    """Dòng của mẫu theo thứ tự. `data`: mã số → (nguồn, công thức, kwargs) cho dòng lấy từ sổ; dòng tổng lấy công thức in trên mẫu."""
    rows = []
    for r in fx['rows']:
        if not r['code']:
            rows.append(row(f"heading_{len([x for x in rows if x['referenceCode'].startswith('heading')]) + 1}", r['name'], 'blankLine', None, indent=0, bold=True))
            continue
        code = r['code']
        ref = f'ms_{code}'
        name = r['name']
        if code in data:
            source, formula, kw = data[code]
            kw = dict(kw)
            kw.setdefault('indent', level_of(name))
            kw.setdefault('bold', is_bold(name))
            rows.append(row(ref, printed_name(r), source, formula, **kw))
        else:
            f = printed_formula(r)
            if f is None:
                raise SystemExit(f'chỉ tiêu {code} ({name}) chưa có nguồn số liệu và mẫu không ghi công thức')
            rows.append(row(ref, printed_name(r), 'calculatedAmount', f, indent=level_of(name), bold=is_bold(name) or name.startswith('Lưu chuyển') or name.startswith('Tiền và tương đương')))
    return rows


# ----------------------------------------------------------------------------------------------------------------------------- B01b
def b01_common_equity():
    """Các chỉ tiêu vốn chủ sở hữu giống nhau ở B01a và B01b (mã khác nhau)."""


B01B = {
    '110': ('accountData', acc_data(['110']), dict(balance='closingBalance')),
    '121': ('accountData', acc_data(['121']), dict(balance='closingBalance')),
    '122': ('accountData', acc_data(['122']), dict(balance='closingBalance')),
    '123': ('accountData', acc_data(['123']), dict(balance='closingBalance')),
    '131': ('customSource', src('partyBalance', categories=cat('131'), side='debit', term='short'), {}),
    '132': ('customSource', src('partyBalance', categories=cat('411'), side='debit', term='short'), {}),
    '133': ('customSource', src('balanceBySide', categories=cat('133', '414', '415'), side='debit'), {}),
    '134': ('customSource', src('balanceBySide', categories=cat('134'), side='debit'), {}),
    '135': ('accountData', acc_data(['135']), dict(balance='closingBalance')),
    '141': ('accountData', acc_data(['141']), dict(balance='closingBalance')),
    '142': ('accountData', acc_data(['142']), dict(balance='closingBalance')),
    '151': ('accountData', acc_data(['151']), dict(balance='closingBalance')),
    '152': ('customSource', src('balanceBySide', categories=cat('152', '413'), side='debit'), {}),
    '211': ('customSource', src('partyBalance', categories=cat('131'), side='debit', term='long'), {}),
    '212': ('customSource', src('partyBalance', categories=cat('411'), side='debit', term='long'), {}),
    '213': ('accountData', acc_data(['213']), dict(balance='closingBalance')),
    '214': ('customSource', src('balanceBySide', categories=cat('214', '424'), side='debit'), {}),
    '215': ('accountData', acc_data(['215']), dict(balance='closingBalance')),
    '221': ('accountData', acc_data(['221']), dict(balance='closingBalance')),
    '222': ('accountData', acc_data(['222']), dict(balance='closingBalance')),
    '231': ('accountData', acc_data(['231']), dict(balance='closingBalance')),
    '232': ('accountData', acc_data(['232']), dict(balance='closingBalance')),
    '240': ('accountData', acc_data(['240']), dict(balance='closingBalance')),
    '251': ('accountData', acc_data(['251']), dict(balance='closingBalance')),
    '252': ('accountData', acc_data(['252']), dict(balance='closingBalance')),
    '253': ('accountData', acc_data(['253']), dict(balance='closingBalance')),
    '260': ('customSource', src('balanceBySide', categories=cat('260'), side='debit'), {}),
    '411': ('customSource', src('partyBalance', categories=cat('411'), side='credit', term='short'), {}),
    '412': ('customSource', src('partyBalance', categories=cat('131'), side='credit', term='short'), {}),
    '413': ('customSource', src('balanceBySide', categories=cat('413'), side='credit'), {}),
    '414': ('customSource', src('balanceBySide', categories=cat('414'), side='credit'), {}),
    '415': ('customSource', src('balanceBySide', categories=cat('415', '133', '134'), side='credit'), {}),
    '416': ('customSource', src('balanceBySide', categories=cat('416'), side='credit'), {}),
    '417': ('customSource', src('balanceBySide', categories=cat('417'), side='credit'), {}),
    '418': ('accountData', acc_data(['418']), dict(balance='closingBalance', reverse=True)),
    '421': ('customSource', src('partyBalance', categories=cat('411'), side='credit', term='long'), {}),
    '422': ('customSource', src('partyBalance', categories=cat('131'), side='credit', term='long'), {}),
    '423': ('accountData', acc_data(['423']), dict(balance='closingBalance', reverse=True)),
    '424': ('customSource', src('balanceBySide', categories=cat('424', '214', '260'), side='credit'), {}),
    '425': ('customSource', src('balanceBySide', categories=cat('425'), side='credit'), {}),
    '426': ('customSource', src('balanceBySide', categories=cat('426'), side='credit'), {}),
    '427': ('accountData', acc_data(['427']), dict(balance='closingBalance', reverse=True)),
    '511': ('accountData', acc_data(['511']), dict(balance='closingBalance', reverse=True)),
    '512': ('accountData', acc_data(['512']), dict(balance='closingBalance', reverse=True)),
    '513': ('accountData', acc_data(['513']), dict(balance='closingBalance', reverse=True)),
    '514': ('accountData', acc_data(['514']), dict(balance='closingBalance', reverse=True)),
    '515': ('accountData', acc_data(['515']), dict(balance='closingBalance', reverse=True)),
    '516': ('accountData', acc_data(['516']), dict(balance='closingBalance', reverse=True)),
    '517': ('calculatedAmount', 'h517a_ad+h517a_u+h517b_ad+h517b_u', {}),
}
# B01b-DNN: 110 là dòng tổng ở mẫu ("I. Tiền và các khoản tương đương tiền") nhưng lấy từ sổ theo nhóm 110; không có công thức in.

B01A = {
    '110': B01B['110'],
    '121': B01B['121'],
    '122': ('accountData', acc_data(['123', '253']), dict(balance='closingBalance')),
    '123': ('accountData', acc_data(['251']), dict(balance='closingBalance')),
    '124': ('accountData', acc_data(['122', '252']), dict(balance='closingBalance')),
    '131': ('customSource', src('partyBalance', categories=cat('131'), side='debit', term='all'), {}),
    '132': ('customSource', src('partyBalance', categories=cat('411'), side='debit', term='all'), {}),
    '133': B01B['213'],
    '134': ('customSource', src('balanceBySide', categories=cat('133', '214', '414', '415', '424'), side='debit'), {}),
    '135': ('customSource', src('balanceBySide', categories=cat('134'), side='debit'), {}),
    '136': ('accountData', acc_data(['135', '215']), dict(balance='closingBalance')),
    '141': B01B['141'],
    '142': B01B['142'],
    '151': B01B['221'],
    '152': B01B['222'],
    '161': B01B['231'],
    '162': B01B['232'],
    '170': B01B['240'],
    '181': B01B['151'],
    '182': ('customSource', src('balanceBySide', categories=cat('152', '260', '413'), side='debit'), {}),
    '311': ('customSource', src('partyBalance', categories=cat('411'), side='credit', term='all'), {}),
    '312': ('customSource', src('partyBalance', categories=cat('131'), side='credit', term='all'), {}),
    '313': B01B['413'],
    '314': B01B['414'],
    '315': ('customSource', src('balanceBySide', categories=cat('415', '424', '133', '134', '214', '260'), side='credit'), {}),
    '316': ('customSource', src('balanceBySide', categories=cat('416', '425'), side='credit'), {}),
    '317': B01B['423'],
    '318': ('customSource', src('balanceBySide', categories=cat('417', '426'), side='credit'), {}),
    '319': B01B['418'],
    '320': B01B['427'],
    '411': B01B['511'],
    '412': B01B['512'],
    '413': B01B['513'],
    '414': B01B['514'],
    '415': B01B['515'],
    '416': B01B['516'],
    '417': ('calculatedAmount', 'h417a_ad+h417a_u+h417b_ad+h417b_u', {}),
}


def b01_template(fx, data, name, key, total_assets, total_liab_equity, profit_code):
    rows = build_form(fx, data)
    pfx = f'h{profit_code}'
    # Lợi nhuận chưa phân phối: sổ 421 (năm trước, năm nay) cộng phần lãi lỗ chưa kết chuyển vào 421 (số dư các tài khoản doanh thu, chi phí, 911).
    helpers = [
        row(f'{pfx}a_ad', '', 'accountData', acc_data(['517a']), indent=2, hidden=True, reverse=True, balance='closingBalance'),
        row(f'{pfx}a_u', '', 'customSource', src('unclosedProfit', scope='priorYears'), indent=2, hidden=True),
        row(f'{pfx}b_ad', '', 'accountData', acc_data(['517b']), indent=2, hidden=True, reverse=True, balance='closingBalance'),
        row(f'{pfx}b_u', '', 'customSource', src('unclosedProfit', scope='currentYear'), indent=2, hidden=True),
        row('check_balance', 'Chênh lệch kiểm: tổng tài sản trừ tổng nguồn vốn', 'calculatedAmount', f'ms_{total_assets}-ms_{total_liab_equity}', indent=0, hidden=True, hide_empty=True),
    ]
    return dict(
        templateName=name, reportType='balanceSheet', columnLayout='asAt', compareDefault='openingOfYear', negativeStyle='parentheses', key=key,
        rows=rows + helpers,
    )


# ------------------------------------------------------------------------------------------------------------------------------ B02
def pl(side, cats, excl=('911',), **kw):
    return ('customSource', src('plMovement', categories=cat(*cats), side=side, excludeCounter=list(excl), **kw), {})


B02 = {
    '01': pl('credit', ['B02-01']),
    # C7 của đặc tả: Nợ 511 đối ứng Có 111, 112, 131, không kể thuế gián thu (Nợ 511 đối ứng Có 333).
    '02': pl('debit', ['B02-01'], excl=('911', '333')),
    '11': pl('debit', ['B02-11']),
    '21': pl('credit', ['B02-21']),
    '22': pl('debit', ['B02-22', 'B02-23']),
    '23': pl('debit', ['B02-23']),
    '24': pl('debit', ['B02-24']),
    '31': pl('credit', ['B02-31']),
    '32': pl('debit', ['B02-32']),
    '51': pl('debit', ['B02-51']),
}

# ------------------------------------------------------------------------------------------------------------------------------ B03
OUT_INDICATORS = {'02', '03', '04', '05', '07', '21', '23', '32', '34', '35'}


def cash(code):
    return ('customSource', src('cashDirect', indicator=code, framework='tt133'), dict(reverse=code in OUT_INDICATORS))


B03D = {c: cash(c) for c in ['01', '02', '03', '04', '05', '06', '07', '21', '22', '23', '24', '25', '31', '32', '33', '34', '35']}
B03_COMMON = {
    '60': ('accountData', acc_data(['110']), dict(balance='openingBalance')),
    '61': ('customSource', src('fxRevaluation', scope='cash', kind='net'), {}),
}
B03D.update(B03_COMMON)

MOVE_ASSET = dict(framework='tt133')
B03I = {
    '01': ('customSource', src('profitBeforeTax', framework='tt133'), {}),
    '03': ('customSource', src('accountMovement', categories=cat('222', '232'), side='credit', excludeCounterAccounts=['241', '353', '356'], framework='tt133'), {}),
    '04': ('customSource', src('accountMovement', categories=cat('122', '252', '135', '215', '142', '417', '426'), side='credit_minus_debit', framework='tt133'), {}),
    '05': ('customSource', src('fxRevaluation', scope='nonCash', kind='net'), dict(reverse=True)),
    '06': ('calculatedAmount', '-(h06_a+h06_b)', {}),
    '07': ('customSource', src('plMovement', categories=cat('B02-23'), side='debit', excludeCounter=['911']), {}),
    '08': ('calculatedAmount', 'h08_a-h08_b', {}),
    '10': ('customSource', src('accountMovement', categories=cat('131', '133', '134', '214', '151'), side='debit_minus_credit', excludeAccounts=['1332'], framework='tt133'), dict(reverse=True)),
    '11': ('customSource', src('accountMovement', categories=cat('141'), side='debit_minus_credit', framework='tt133'), dict(reverse=True)),
    '12': ('customSource', src('accountMovement', categories=cat('411', '413', '414', '415'), side='credit_minus_debit', excludeAccounts=['3334'], excludeCounterAccounts=['1332'], excludeInvestingPayables=True, framework='tt133'), {}),
    '13': ('customSource', src('accountMovement', categories=cat('152', '260'), side='debit_minus_credit', framework='tt133'), dict(reverse=True)),
    '14': ('customSource', src('accountMovement', categories=cat('121'), side='debit_minus_credit', framework='tt133'), dict(reverse=True)),
    '15': cash('04'),
    '16': cash('05'),
    # Only the money no earlier line of the indirect method already counts (the profit, the working capital, the provisions).
    '17': ('customSource', src('cashDirect', indicator='06', indirect=True, framework='tt133'), {}),
    '18': ('customSource', src('cashDirect', indicator='07', indirect=True, framework='tt133'), dict(reverse=True)),
}
for c in ['21', '22', '23', '24', '25', '31', '32', '33', '34', '35']:
    B03I[c] = cash(c)
B03I.update(B03_COMMON)


def b03_template(fx, data, name, key, extra):
    rows = build_form(fx, data)
    # Mẫu in của B03 gián tiếp không có mã số 40 và 50 nhưng hướng dẫn lập có cách tính và mã 70 = 50 + 60 + 61: dòng tính ẩn (C6 của đặc tả).
    if key == 'B03I':
        at = next(i for i, r in enumerate(rows) if r['referenceCode'] == 'ms_60')
        rows[at:at] = [
            row('h40', '', 'calculatedAmount', 'ms_31+ms_32+ms_33+ms_34+ms_35', indent=0, hidden=True),
            row('h50', '', 'calculatedAmount', 'ms_20+ms_30+h40', indent=0, hidden=True),
        ]
        for r in rows:
            if r['referenceCode'] == 'ms_70':
                r['calculationFormula'] = 'h50+ms_60+ms_61'
    rows += extra
    rows += [
        row('h_cash_close', '', 'accountData', acc_data(['110']), indent=0, hidden=True, balance='closingBalance'),
        row('check_cash', 'Chênh lệch kiểm: tiền cuối kỳ trừ tiền trên báo cáo tình hình tài chính', 'calculatedAmount', 'ms_70-h_cash_close', indent=0, hidden=True, hide_empty=True),
    ]
    return dict(templateName=name, reportType='cashFlow', columnLayout='period', compareDefault='priorYear', negativeStyle='parentheses', key=key, rows=rows)


def b03i_extra():
    return [
        row('h06_a', '', 'customSource', src('plMovement', categories=cat('B02-21'), side='credit', excludeCounter=['911'], excludeRevaluation=True), indent=0, hidden=True),
        row('h06_b', '', 'customSource', src('disposalGainLoss', framework='tt133'), indent=0, hidden=True),
        row('h08_a', '', 'customSource', src('accountMovement', categories=cat('427'), side='credit', counterRoot='expense', framework='tt133'), indent=0, hidden=True),
        row('h08_b', '', 'customSource', src('accountMovement', categories=cat('427'), side='debit', counterRoot='income', framework='tt133'), indent=0, hidden=True),
    ]


def main():
    b01a, b01b, b02 = load('b01a-dnn.json'), load('b01b-dnn.json'), load('b02-dnn.json')
    b03d, b03i = load('b03-dnn-direct.json'), load('b03-dnn-indirect.json')
    templates = [
        b01_template(b01a, B01A, 'TT133 B01a-DNN Báo cáo tình hình tài chính', 'B01a', '200', '500', '417'),
        b01_template(b01b, B01B, 'TT133 B01b-DNN Báo cáo tình hình tài chính', 'B01b', '300', '600', '517'),
        dict(
            templateName='TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh', reportType='profitAndLoss', columnLayout='period',
            compareDefault='priorYear', negativeStyle='parentheses', key='B02', rows=build_form(b02, B02),
        ),
        b03_template(b03i, B03I, 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'B03I', b03i_extra()),
        b03_template(b03d, B03D, 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'B03D', []),
    ]
    # Thẻ tóm tắt trên đầu màn hình và biểu đồ: các dòng tổng của từng mẫu.
    summary = {'B01a': ['200', '500'], 'B01b': ['300', '600'], 'B02': ['10', '20', '50', '60'], 'B03I': ['20', '30', '70'], 'B03D': ['20', '30', '40', '70']}
    for t in templates:
        for r in t['rows']:
            if r['referenceCode'].replace('ms_', '') in summary[t['key']] and r['referenceCode'].startswith('ms_'):
                r['includeInCharts'] = True
    def ts_value(v):
        if isinstance(v, bool):
            return 'true' if v else 'false'
        if isinstance(v, int):
            return str(v)
        return "'" + v.replace('\\', '\\\\').replace("'", "\\'") + "'"

    def ts_row(r):
        lines = ['      {']
        for k in ['referenceCode', 'displayName', 'indentationLevel', 'dataSource', 'boldText', 'italicText', 'hiddenCalculation', 'hideWhenEmpty', 'reverseSign', 'balanceType', 'calculationFormula', 'includeInCharts']:
            if k in r:
                lines.append(f'        {k}: {ts_value(r[k])},')
        lines.append('      },')
        return '\n'.join(lines)

    out = [
        '// Sinh bởi scripts/circulars/tt133_gen_templates.py từ tests/fixtures/circulars/tt133/*.json (không sửa tay; sửa tập lệnh rồi sinh lại).',
        '// Tên dòng, mã số, thứ tự và công thức của dòng tổng là chữ của mẫu trong Thông tư 133/2016/TT-BTC (Công báo 1103 + 1104, 1105 + 1106).',
        "import type { TemplateSeed } from './template-types.js';",
        '',
        'export const TT133_TEMPLATES: readonly TemplateSeed[] = [',
    ]
    for t in templates:
        out.append('  {')
        for k in ['templateName', 'reportType', 'columnLayout', 'compareDefault', 'negativeStyle', 'key']:
            out.append(f'    {k}: {ts_value(t[k])},')
        out.append('    rows: [')
        for r in t['rows']:
            out.append(ts_row(r).replace('\n      ', '\n      '))
        out.append('    ],')
        out.append('  },')
    out.append('];')
    out.append('')
    open(os.path.join(OUT, 'tt133-templates.ts'), 'w', encoding='utf8').write('\n'.join(out))

    cats = [
        '// Sinh bởi scripts/circulars/tt133_gen_templates.py từ scripts/circulars/tt133_categories.py (không sửa tay).',
        "import type { CategorySeed } from './tt99-categories.js';",
        '',
        'export const TT133_CATEGORIES: readonly CategorySeed[] = [',
    ]
    for code, name, root in CATEGORIES:
        cats.append(f"  {{ name: {ts_value(category_name(code))}, rootType: '{root}' }},")
    cats.append('];')
    cats.append('')
    open(os.path.join(OUT, 'tt133-categories.ts'), 'w', encoding='utf8').write('\n'.join(cats))
    print('ok', [len(t['rows']) for t in templates])


main()
