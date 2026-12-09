"""Gói các tệp trích trung gian thành fixture cuối trong tests/fixtures/circulars/tt133/.
Dùng: python3 -I tt133_build.py <thư mục out> <acc.json> <thư mục đích>
Ghi `source.pages` (số trang Công báo) và `source.verifiedAgainst` (trang đã soát bằng mắt, trang chỉ dựa lớp chữ)."""
import json, sys, os
out, acc, dest = sys.argv[1:4]
os.makedirs(dest, exist_ok=True)
DOC = 'Công báo số 1103 + 1104 và 1105 + 1106 ngày 12-10-2016'
# (tệp, trang, trang soát bằng mắt, trang chỉ dựa lớp chữ + bất biến phân tích)
SRC = {
 'b01a-dnn':   ('Công báo 1103 + 1104, trang 82 đến 83', 'trang 82, 83 (soát bằng mắt, đủ 49 dòng)', ''),
 'b01b-dnn':   ('Công báo 1103 + 1104, trang 84 đến 87', 'trang 86, 87 (soát bằng mắt)', 'trang 84, 85: lớp chữ của Công báo, kiểm bất biến công thức'),
 'b01-dnnklt': ('Công báo 1105 + 1106, trang 1 đến 3', '', 'lớp chữ của Công báo, kiểm bất biến công thức; chưa soát ảnh'),
 'b02-dnn':    ('Công báo 1105 + 1106, trang 4', 'trang 4 (soát bằng mắt, đủ 16 dòng)', ''),
 'b03-dnn-direct': ('Công báo 1105 + 1106, trang 5 đến 6', 'trang 5 (soát bằng mắt)', 'trang 6: lớp chữ'),
 'b03-dnn-indirect': ('Công báo 1105 + 1106, trang 7 đến 8', 'trang 8 (soát bằng mắt: mẫu in không có mã 40 và 50)', 'trang 7: lớp chữ'),
 'b09-dnn':    ('Công báo 1105 + 1106, trang 9 đến 18', '', 'lớp chữ của Công báo; chưa soát ảnh'),
 'b09-dnnklt': ('Công báo 1105 + 1106, trang 19 đến 25', '', 'lớp chữ của Công báo; chưa soát ảnh'),
 'b01-dnsn':   ('Công báo 1105 + 1106, trang 26 đến 27', '', 'lớp chữ của Công báo; chưa soát ảnh'),
 'b02-dnsn':   ('Công báo 1105 + 1106, trang 28', '', 'lớp chữ của Công báo; chưa soát ảnh'),
 'b09-dnsn':   ('Công báo 1105 + 1106, trang 29 đến 30', '', 'lớp chữ của Công báo; chưa soát ảnh'),
 'f01-dnn':    ('Công báo 1105 + 1106, trang 31; hướng dẫn lập: Điều 83', 'trang 31 (soát bằng mắt)', ''),
}
for name,(pages,eyes,textonly) in SRC.items():
    d = json.load(open(f'{out}/{name}.json'))
    s = d['source']['documents'][0]
    s['pages'] = pages
    d['source']['verifiedAgainst'] = {'byEye': eyes or None, 'textLayerOnly': textonly or None,
        'rule': 'bản Công báo chính thức thắng bản gõ lại; hai nguồn lệch nhau thì theo Công báo'}
    json.dump(d, open(f'{dest}/{name}.json','w'), ensure_ascii=False, indent=2); open(f'{dest}/{name}.json','a').write('\n')
a = json.load(open(acc))
a['source']['verifiedAgainst'] = {'byEye': 'Công báo 1103 + 1104 trang 76, 77', 'textLayerOnly': 'trang 78 đến 82; 19 câu "có N tài khoản cấp 2" đều khớp số cấp 2 đã trích',
    'rule': 'bản Công báo chính thức thắng bản gõ lại'}
json.dump(a, open(f'{dest}/accounts.json','w'), ensure_ascii=False, indent=2); open(f'{dest}/accounts.json','a').write('\n')
f = json.load(open(f'{out}/forms.json'))
f['source']['verifiedAgainst'] = {'byEye': '01-TT, 02-TT (ảnh trang Công báo)', 'textLayerOnly': None, 'rule': 'bản Công báo chính thức thắng bản gõ lại'}
json.dump(f, open(f'{dest}/forms.json','w'), ensure_ascii=False, indent=2); open(f'{dest}/forms.json','a').write('\n')
