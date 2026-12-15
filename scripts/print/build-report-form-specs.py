"""Reads the printed words of each form of Thông tư 99 and 133 from the shipped Word templates and writes
server/accounting/reports/output/form-specs.ts (then run prettier on it). See .agents/rules/import-export.md, "Mẫu xuất báo cáo"."""
import re,json
# need full tables not truncated: re-extract minimal needed
import zipfile
import pathlib
ROOT=pathlib.Path(__file__).resolve().parents[2]
T=str(ROOT/'server/print/templates')+'/'
OUT=ROOT/'server/accounting/reports/output/form-specs.ts'
def txt(x):
    t=''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>',x))
    return t.replace('&quot;','"').replace('&amp;','&').replace('&lt;','<').replace('&gt;','>').replace('“','"').replace('”','"').strip()
def tcs(r): return [re.sub(r'\s+',' ',c) for c in [txt(c) for c in re.findall(r'<w:tc>.*?</w:tc>',r,flags=re.S)]]
MAP={
'tt99b01':'b01-dn','tt99b02':'b02-dn','tt99b03:indirect':'b03-dn-gian-tiep','tt99b03:direct':'b03-dn-truc-tiep',
'tt99b01klt':'b01-tt99-dnklt','tt99b02klt':'b02-tt99-dnklt','tt99b03klt:indirect':'b03-tt99-dnklt-gian-tiep','tt99b03klt:direct':'b03-tt99-dnklt-truc-tiep',
'tt99b01a':'b01a-tt99','tt99b02a':'b02a-tt99','tt99b03a:indirect':'b03a-tt99-gian-tiep','tt99b03a:direct':'b03a-tt99-truc-tiep',
'tt99b01b':'b01b-tt99','tt99b02b':'b02b-tt99','tt99b03b':'b03b-tt99',
'tt133b01a':'b01a-dnn','tt133b01b':'b01b-dnn','tt133b01klt':'b01-dnnklt','tt133b01sn':'b01-dnsn','tt133b02':'b02-dnn','tt133b02sn':'b02-dnsn',
'tt133b03:indirect':'b03-dnn-gian-tiep','tt133b03:direct':'b03-dnn-truc-tiep',
'tt133b09dnn':'b09-dnn','tt133b09dnnklt':'b09-dnnklt','tt133b09dnsn':'b09-dnsn','tt99b09dn':'b09-dn','tt99b09dnklt':'b09-dnklt','tt99b09a':'b09a-dn'}
out={}
for key,f in MAP.items():
    x=zipfile.ZipFile(T+f+'.docx').read('word/document.xml').decode('utf8')
    body=x[x.index('<w:body>'):]
    parts=re.split(r'(<w:tbl>.*?</w:tbl>)',body,flags=re.S)
    tables=[];post=[];seen=False
    for p in parts:
        if p.startswith('<w:tbl>'):
            tables.append([tcs(r) for r in re.findall(r'<w:tr[ >].*?</w:tr>',p,flags=re.S)]); seen=True
        elif seen:
            post+= [q for q in [txt(q) for q in re.findall(r'<w:p[ >].*?</w:p>',p,flags=re.S)] if q]
    # code/issued from table0 cell1
    c=tables[0][0][1]
    m=re.match(r'(Mẫu số\s*)(.*?)(\(Kèm theo.*|Ban hành theo.*)$',c)
    code=re.sub(r'\s+',' ',m.group(2)).strip().replace('–','-')
    issued=m.group(3).strip()
    if issued.startswith('Ban hành'): issued='('+issued+')'
    # headers
    hasnum = len(tables)>1 and len(tables[1])>1 and tables[1][1][:5]==['1','2','3','4','5']
    head=tables[1][0][0] if hasnum else ''
    colsuf=' (3)' if hasnum and tables[1][0][3].endswith('(3)') else ''
    sig=None
    for t in tables:
        if t and t[0] and 'NGƯỜI' in t[0][0] and 'Ký' in t[0][0]: sig=t[0]
    signers=[]
    for s in sig or []:
        mm=re.match(r'(.*?)(\(.*\))$',s); signers.append([mm.group(1).strip(),mm.group(2)])
    ui=([i for i,p in enumerate(post) if p.startswith('Đơn vị tính')] or [i for i,p in enumerate(post) if p.startswith('I. ')])[0]
    isnote=not post[ui].startswith('Đơn vị')
    lines=[];psuf=''
    for p in post[1:ui]:
        if re.match(r'(Tại ngày|Kỳ kế toán từ|Năm )',p):
            if p.endswith('(1)'): psuf=' (1)'
            lines.append('{period}')
        else: lines.append(p)
    rest=post[ui+1:] if not isnote else []
    signoff=''
    if isnote: signoff='Lập, ngày... tháng... năm...'
    notes=[]
    for p in rest:
        if re.match(r'(Lập|Phê duyệt), ngày',p): signoff=p
        else: notes.append(p)
    kind='asAt' if any(l=='{period}' for l in lines) and re.match(r'Tại',post[1:ui][[i for i,l in enumerate(lines) if l=='{period}'][0]]) else ('year' if any(re.match(r'Năm ',p) for p in post[1:ui]) else 'range')
    if isnote:
        keep=[]
        for l in lines:
            if l=='{period}' or l.startswith('('): keep.append(l)
            else: break
        lines=keep; notes=[]
    out[key]=dict(code=code,issued=issued,title=post[0],lines=lines,period=kind,periodSuffix=psuf,head=head,colSuffix=colsuf,numbered=hasnum,signOff=signoff,signers=signers,notes=notes)

def q(v): return json.dumps(v,ensure_ascii=False)
ts=["/* eslint-disable */","// @generated: the printed words of each form of Thông tư 99/2025/TT-BTC and Thông tư 133/2016/TT-BTC, read from the shipped Word","// templates (server/print/templates/*.docx) by the script described in .agents/rules/import-export.md (\"Mẫu xuất báo cáo\"). Do not edit by hand.","export interface FormSpec {"," readonly code: string; readonly issued: string; readonly title: string;"," /** Lines under the title, in the order of the form; `{period}` is the line of the period. */"," readonly lines: readonly string[];"," readonly period: 'asAt' | 'range' | 'year'; readonly periodSuffix: string;"," /** The title of the first column; empty when the form has no numbered table (B09). */"," readonly head: string; readonly colSuffix: string; readonly numbered: boolean;"," readonly signOff: string;"," readonly signers: readonly (readonly [string, string])[];"," readonly notes: readonly string[];","}","","export const FORM_SPECS: Readonly<Record<string, FormSpec>> = {"]
for k,v in out.items():
    ts.append(' %s: {'%q(k))
    for f in ['code','issued','title','lines','period','periodSuffix','head','colSuffix','numbered','signOff','signers','notes']:
        ts.append('  %s: %s,'%(f,q(v[f])))
    ts.append(' },')
ts.append('};')
open(OUT,'w').write('\n'.join(ts)+'\n')
print(len(out))
