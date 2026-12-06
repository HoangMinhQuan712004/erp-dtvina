#!/usr/bin/env python3
"""Builds index.html: one row per table, widths side by side, before above after. Usage: gen-sheet.py <dir>"""
import json, os, re, sys, html

d = sys.argv[1]
reports = {}
for tag in ('before', 'after'):
    p = os.path.join(d, f'report-{tag}.json')
    reports[tag] = json.load(open(p)) if os.path.exists(p) else {}

files = [f for f in os.listdir(d) if f.endswith('.png')]
pat = re.compile(r'^(?P<screen>.+?)-(?P<t>t\d+|panel)-(?P<w>\d+)(?P<dark>-dark)?-(?P<tag>before|after)\.png$')
rows = {}
for f in files:
    m = pat.match(f)
    if not m:
        continue
    key = (m['screen'], m['t'])
    rows.setdefault(key, {}).setdefault((int(m['w']), bool(m['dark'])), {})[m['tag']] = f

def issues(tag, screen, t, w, dark):
    r = reports[tag].get(f"{screen}-{t}-{w}{'-dark' if dark else ''}")
    return r['issues'] if r else None

out = ['<!doctype html><meta charset="utf-8"><title>Line edit sweep</title>',
       '<style>body{font:13px system-ui;margin:16px;background:#fafafa;color:#111}h2{margin:28px 0 6px;font-size:16px}'
       '.row{display:flex;gap:10px;align-items:flex-start;overflow-x:auto;padding-bottom:6px}'
       '.cell{flex:none}.cell h4{margin:0 0 3px;font-size:12px;color:#555}.cell img{display:block;border:1px solid #ccc;max-width:560px;height:auto}'
       '.cell .tag{font-size:11px;color:#777}.bad{color:#b00020;font-size:11px;max-width:560px}.ok{color:#0a7a2f;font-size:11px}'
       'nav a{margin-right:8px}</style>', '<h1>Line tables while editing: before and after</h1>',
       '<p>One block per table; each column a width (dark ones marked); top the image before the fix, below it after. Red text: what the in-page audit found.</p>']
screens = sorted({k[0] for k in rows})
out.append('<nav>' + ''.join(f'<a href="#{html.escape(s)}">{html.escape(s)}</a>' for s in screens) + '</nav>')
for (screen, t) in sorted(rows):
    out.append(f'<h2 id="{html.escape(screen)}">{html.escape(screen)} / {t}</h2>')
    for tag in ('before', 'after'):
        out.append(f'<div class="row">')
        for (w, dark) in sorted(rows[(screen, t)], key=lambda x: (x[1], -x[0])):
            f = rows[(screen, t)][(w, dark)].get(tag)
            label = f'{w}{" dark" if dark else ""} {tag}'
            if not f:
                out.append(f'<div class="cell"><h4>{label}</h4><div class="tag">no image</div></div>')
                continue
            iss = issues(tag, screen, t, w, dark)
            msg = '<div class="ok">audit: clean</div>' if iss == [] else ('<div class="bad">' + '<br>'.join(html.escape(x) for x in (iss or [])[:6]) + '</div>')
            out.append(f'<div class="cell"><h4>{label}</h4><img loading="lazy" src="{html.escape(f)}">{msg}</div>')
        out.append('</div>')
open(os.path.join(d, 'index.html'), 'w').write('\n'.join(out))
print('rows', len(rows))
