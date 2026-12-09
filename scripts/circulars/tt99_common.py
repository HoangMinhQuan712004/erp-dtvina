"""Shared helpers for the fixtures of Thong tu 99/2025/TT-BTC (the forms of Phu luc IV).

Sources (see `docs/design/accounting-fields/tt99-doi-chieu.md`, section 1):
- the signed scan of the Ministry of Finance (778 pages, no text layer): the form pages are read by eye from page images (`pdftoppm -r 100`);
  printed page N of Phu luc IV muc 1 is file page N + 601, so the file page is what `pdfPage` holds.
- the Cong bao PDFs with a text layer (so 1577+1578 to 1581+1582, 16-11-2025): `pdftotext -layout` gives the text used to type the forms and the
  guidance; every line is then checked against the page image, and the page image wins when the two differ.
"""
import json
import re
import sys

PDF_DOC = {
    'title': 'Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính hướng dẫn chế độ kế toán doanh nghiệp (bản ký số của Bộ Tài chính, 30/10/2025, 778 trang, bản scan)',
    'url': 'https://einvoice.vn/FileUpload/images/File/dd667042-286c-40c7-b29b-e7744329f28f.pdf',
    'retrieved': '2026-12-09',
}
CB_URL = {
    '1577': 'https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2025/10/46529/59652-1-20251577-157899-2025-tt-btc.pdf',
    '1579': 'https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2025/10/46529/59655-1-20251579-158099-2025-tt-btc.pdf',
    '1581': 'https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2025/10/46529/59658-1-20251581-158299-2025-tt-btc.pdf',
}
CB_ISSUE = {'1577': '1577 + 1578', '1579': '1579 + 1580', '1581': '1581 + 1582'}

PAGE_HEADER = re.compile(r'^\s*(\d+\s+)?CÔNG BÁO/Số [0-9 +]+/Ngày [0-9-]+(\s+\d+)?\s*$')


def pdf_doc(pages):
    return dict(PDF_DOC, pages=pages)


def cb_doc(issue, pages):
    return {
        'title': 'Công báo số %s ngày 16-11-2025, Thông tư 99/2025/TT-BTC (bản có lớp chữ, dùng để đối chiếu máy)' % CB_ISSUE[issue],
        'url': CB_URL[issue],
        'retrieved': '2026-12-09',
        'pages': pages,
    }


def read_lines(path):
    with open(path, encoding='utf-8') as handle:
        return [line.rstrip('\n').replace('\f', '') for line in handle]


def strip_headers(lines):
    return [line for line in lines if not PAGE_HEADER.match(line)]


def paragraphs(lines):
    """Unwrap `pdftotext -layout` lines of the guidance into paragraphs: a line indented by 3 or more spaces starts a paragraph,
    a line at column 0 continues the previous one."""
    out = []
    for line in strip_headers(lines):
        if not line.strip():
            continue
        if re.match(r'^\s{3,}\S', line) or not out:
            out.append(line.strip())
        else:
            out[-1] += ' ' + line.strip()
    return out


def write_json(path, data):
    with open(path, 'w', encoding='utf-8') as handle:
        json.dump(data, handle, ensure_ascii=False, indent=1)
        handle.write('\n')


def die(message):
    print(message, file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------- two-way spellings (checked on the scan, see verifiedAgainst.spelling)
SPELLING_FAMILIES = {
    'lí/lý': ('lí', 'lý'), 'luỹ/lũy': ('luỹ', 'lũy'), 'hoá/hóa': ('hoá', 'hóa'), 'quí/quý': ('quí', 'quý'),
    'tuỳ/tùy': ('tuỳ', 'tùy'), 'thoả/thỏa': ('thoả', 'thỏa'), 'toả/tỏa': ('toả', 'tỏa'), 'huỷ/hủy': ('huỷ', 'hủy'),
    'uỷ/ủy': ('uỷ', 'ủy'), 'xoá/xóa': ('xoá', 'xóa'), 'hoà/hòa': ('hoà', 'hòa'), 'toà/tòa': ('toà', 'tòa'), 'thuỷ/thủy': ('thuỷ', 'thủy'),
}
_WORD = re.compile(r'[^\W\d_]+', re.UNICODE)


def _printed_strings(doc):
    """The strings that carry printed words of the form (not the source block, the description or the layout copy)."""
    skip = {'source', 'note', 'layout', 'signatureBlock', 'indexRow', 'form', 'formLine', 'issuedLine', 'tables'}
    if 'lines' in doc:
        skip |= {'rows'}  # B09: `rows` and `tables` are derived from `lines`
    stack = [(k, v) for k, v in doc.items() if k not in skip]
    while stack:
        _, v = stack.pop()
        if isinstance(v, str):
            yield v
        elif isinstance(v, dict):
            stack.extend(v.items())
        elif isinstance(v, list):
            stack.extend((None, x) for x in v)


def spelling_places(doc):
    """Count every printed word of a two-way spelling family: {family: {spelling: n}}."""
    seen = {}
    for text in _printed_strings(doc):
        for w in _WORD.findall(text):
            for fam, pair in SPELLING_FAMILIES.items():
                if w.lower() in pair:
                    seen.setdefault(fam, {}).setdefault(w.lower(), 0)
                    seen[fam][w.lower()] += 1
    return seen


def spelling_review(doc, corrections, pdf_pages):
    places = spelling_places(doc)
    total = sum(n for fam in places.values() for n in fam.values())
    return {
        'places': total,
        'byFamily': {fam: dict(sorted(v.items())) for fam, v in sorted(places.items())},
        'corrected': len(corrections),
        'checkedOn': 'ảnh trang ký số, ' + pdf_pages + ': từng trang ở 120 dpi, chỗ lệch hoặc khó đọc cắt vùng phóng 200 đến 300 dpi; chữ đã ghi ở đây là chữ in trong bản ký số',
    }
