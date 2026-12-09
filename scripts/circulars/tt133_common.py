"""Shared helpers for extracting data from the Cong bao text of Thong tu 133/2016/TT-BTC.

Input: `full.txt`, the five Cong bao PDFs (so 1099 to 1108, 12-10-2016) run through `pdftotext -layout` and joined in order.
The PDFs carry a real text layer (embedded Times New Roman, signed by the Government portal), so the text is the document's own;
it is still checked page by page against the page images (see `source.verifiedAgainst` in each fixture).
"""
import json
import re
import sys

PAGE_HEADER = re.compile(r'^\s*(\d+\s+)?CÔNG BÁO/Số [0-9 +]+/Ngày [0-9-]+(\s+\d+)?\s*$')

SOURCE_DOCS = [
    {
        'title': 'Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính hướng dẫn Chế độ kế toán doanh nghiệp nhỏ và vừa, Công báo số 1099 + 1100 đến 1107 + 1108, ngày 12-10-2016',
        'url': 'https://congbao.chinhphu.vn/van-ban/thong-tu-so-133-2016-tt-btc-21048.htm',
        'retrieved': '2026-12-09',
        'pages': None,
    }
]


def read_lines(path):
    with open(path, encoding='utf-8') as handle:
        return [line.rstrip('\n') for line in handle]


def strip_headers(lines):
    return [line for line in lines if not PAGE_HEADER.match(line)]


def write_json(path, data):
    with open(path, 'w', encoding='utf-8') as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
        handle.write('\n')


def die(message):
    print(message, file=sys.stderr)
    sys.exit(1)
