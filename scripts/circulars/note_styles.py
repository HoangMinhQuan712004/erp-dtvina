# Writes scripts/print/note-styles.json: how the official gazette sets every line of words of each Thuyết minh (bold, italic),
# for the Word templates (scripts/print/build-templates.ts). Read from the text layer of the gazette PDFs:
#   Thông tư 133: Công báo 1105 + 1106 (file 15583.pdf), https://congbao.chinhphu.vn/van-ban/thong-tu-so-133-2016-tt-btc-21048.htm
#   Thông tư 99:  Công báo 1577 + 1578 and 1579 + 1580, https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2025/10/46529/
# Run from the repository root (needs pdftohtml):
#   python3 scripts/circulars/note_styles.py <15583.pdf> <59652-…pdf> <59655-…pdf>
# A style is "", "b", "i" or "bi". A line set in two styles ("4. Phải thu khác" bold italic, then "(Nêu rõ …)" plain) is a list
# of [text, style] pieces that joined give the fixture's name.
import difflib
import json
import re
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET

FIXTURES = 'tests/fixtures/circulars'
OUT = 'scripts/print/note-styles.json'
TT133, CB1577, CB1579 = sys.argv[1:4]
FORMS = {
    'b09dnn': ('tt133/b09-dnn', [(TT133, 9, 18)]),
    'b09dnnklt': ('tt133/b09-dnnklt', [(TT133, 19, 25)]),
    'b09dnsn': ('tt133/b09-dnsn', [(TT133, 29, 30)]),
    'b09dn': ('tt99/b09-dn', [(CB1577, 50, 95), (CB1579, 1, 2)]),
    'b09dnklt': ('tt99/b09-dnklt', [(CB1579, 1, 42)]),
    'b09a': ('tt99/b09a-dn', [(CB1579, 47, 49)]),
}


def flat(text):
    return ''.join(c for c in unicodedata.normalize('NFC', text).lower() if c.isalnum())


def stream(pdf, first, last):
    """Every letter and digit of the pages, with whether it is bold and italic."""
    xml = subprocess.run(
        ['pdftohtml', '-xml', '-i', '-stdout', '-f', str(first), '-l', str(last), pdf],
        capture_output=True, check=True,
    ).stdout.decode('utf-8', 'replace')
    xml = re.sub(r'<!DOCTYPE[^>]*>', '', xml)
    xml = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', xml)
    fonts, chars = {}, []

    def add(text, bold, italic):
        for c in flat(text or ''):
            chars.append((c, bold, italic))

    def walk(node, bold, italic):
        bold = bold or node.tag == 'b'
        italic = italic or node.tag == 'i'
        add(node.text, bold, italic)
        for child in node:
            walk(child, bold, italic)
            add(child.tail, bold, italic)

    for page in ET.fromstring(xml).iter('page'):
        for spec in page.findall('fontspec'):
            fonts[spec.get('id')] = spec.get('family', '')
        for element in page.findall('text'):
            family = fonts.get(element.get('font'), '')
            walk(element, 'Bold' in family, 'Italic' in family)
    return chars


def locate(text, want, cursor):
    """Where the line starts, looking a little ahead of the line before it."""
    for length in (len(want), 40, 20, 12):
        if length > len(want):
            continue
        hit = text.find(want[:length], cursor)
        if 0 <= hit < cursor + 2500:
            return hit
    return -1


def pieces(name, part):
    """The name cut where its style changes, from the gazette letters `part` that start at the same place."""
    want = flat(name)
    seen = ''.join(c[0] for c in part)
    styles: list = [None] * len(want)
    for a, b, size in difflib.SequenceMatcher(None, want, seen, autojunk=False).get_matching_blocks():
        for k in range(size):
            styles[a + k] = ('b' if part[b + k][1] else '') + ('i' if part[b + k][2] else '')
    last = next((s for s in styles if s is not None), '')
    for k, style in enumerate(styles):
        styles[k] = last = last if style is None else style
    name = unicodedata.normalize('NFC', name)
    per_char, at = [], 0
    for c in name:
        if c.isalnum():
            per_char.append(styles[min(at, len(styles) - 1)])
            at += 1
        else:
            # A bracket that opens belongs to what is inside it; any other mark to what came before.
            ahead = styles[min(at, len(styles) - 1)]
            per_char.append(ahead if c in '(“"' or not per_char else per_char[-1])
    out = []
    for c, style in zip(name, per_char):
        if out and out[-1][1] == style:
            out[-1][0] += c
        else:
            out.append([c, style])
    # A stray letter in another face is the PDF's, not the form's.
    merged = []
    for piece in out:
        if merged and len(flat(piece[0])) < 3:
            merged[-1][0] += piece[0]
        elif merged and merged[-1][1] == piece[1]:
            merged[-1][0] += piece[0]
        else:
            merged.append(piece)
    return merged


result = {}
for key, (fixture_name, ranges) in FORMS.items():
    chars = []
    for pdf, first, last in ranges:
        chars += stream(pdf, first, last)
    text = ''.join(c[0] for c in chars)
    fixture = json.load(open(f'{FIXTURES}/{fixture_name}.json'))
    rows, lost, cursor = {}, [], 0
    for row in fixture['rows']:
        name = row.get('name') or ''
        want = flat(name)
        if len(want) < 3:
            continue
        at = locate(text, want, cursor)
        if at < 0:
            lost.append(row['order'])
            continue
        cut = pieces(name, chars[at:at + len(want) + 60])
        rows[str(row['order'])] = cut[0][1] if len(cut) == 1 else cut
        cursor = at + len(want)

    def style_of(words, start):
        want = flat(words)
        at = text.find(want, start)
        if at < 0:
            return None, -1
        part = chars[at:at + len(want)]
        half = len(part) / 2
        return ('b' if sum(c[1] for c in part) > half else '') + ('i' if sum(c[2] for c in part) > half else ''), at

    _, title_at = style_of(fixture['title'], 0)
    subtitle_line = fixture['layout'].get('subtitleLine')
    subtitle = style_of(subtitle_line, max(title_at, 0))[0] if subtitle_line else None
    heads, cursor = {}, max(title_at, 0)
    for table in fixture.get('tables', []):
        found = text.find(flat(table['title'][:30]), cursor)
        if found >= 0:
            cursor = found
        labels = [table.get('firstColumn')] + table['columns'] + [g['label'] for g in table.get('columnGroups') or []]
        votes = []
        for label in labels:
            if label and len(flat(label)) >= 5:
                style, at = style_of(label, cursor)
                if style is not None and at - cursor < 600:
                    votes.append(style)
        if votes:
            head = {'style': max(set(votes), key=votes.count)}
            # The first column's name is sometimes set apart from the others ("Khoản mục (Chi tiết …)", "(**) Chi phí thuế …").
            label = table.get('firstColumn') or ''
            at = text.find(flat(label), cursor) if len(flat(label)) >= 12 else -1
            if 0 <= at < cursor + 600:
                cut = pieces(label, chars[at:at + len(flat(label)) + 60])
                if len(cut) > 1 or cut[0][1] != head['style']:
                    head['first'] = cut
            heads[table['id']] = head
    result[key] = {'subtitle': subtitle, 'rows': rows, 'heads': heads}
    print(key, 'lines', len(rows), 'not found', lost, 'subtitle', subtitle, file=sys.stderr)

with open(OUT, 'w') as out:
    json.dump(result, out, ensure_ascii=False, indent=1)
    out.write('\n')
