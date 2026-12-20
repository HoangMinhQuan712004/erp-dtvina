/**
 * Small writers for the DOCX and XLSX files the application ships as print templates (`server/print/templates/`).
 * Only what the Ministry of Finance forms need: paragraphs with dot leaders, tables, signature rows, and an Excel sheet
 * with fixed rows, merged cells and a page set to the paper. The Carbone tags are plain text inside a run, so one tag
 * is always one `<w:t>` (a tag split over runs is the thing the template check refuses).
 */
import JSZip from 'jszip';

export const FONT = 'Times New Roman';

export const esc = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export interface RunProps {
  readonly b?: boolean;
  readonly i?: boolean;
  readonly u?: boolean;
  /** Half points: 26 is 13 pt. */
  readonly size?: number;
  readonly caps?: boolean;
}

export function run(text: string, props: RunProps = {}): string {
  const pr =
    (props.b ? '<w:b/><w:bCs/>' : '') +
    (props.i ? '<w:i/><w:iCs/>' : '') +
    (props.caps ? '<w:caps/>' : '') +
    (props.u ? '<w:u w:val="single"/>' : '') +
    (props.size
      ? `<w:sz w:val="${props.size}"/><w:szCs w:val="${props.size}"/>`
      : '');
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}

export const tab = (): string => '<w:r><w:tab/></w:r>';

export interface ParaProps {
  readonly align?: 'left' | 'center' | 'right' | 'both';
  readonly before?: number;
  readonly after?: number;
  readonly line?: number;
  readonly left?: number;
  readonly hanging?: number;
  readonly keepNext?: boolean;
  /** A tab stop with dots up to this position (twips): "Họ và tên: ………". */
  readonly dotTab?: number;
  readonly tabs?: readonly { pos: number; val: 'left' | 'right' | 'center' }[];
  readonly run?: RunProps;
}

/** `content` is text (one run with `props.run`) or ready runs. */
export function para(
  content: string | readonly string[],
  props: ParaProps = {},
): string {
  const tabs =
    (props.dotTab
      ? `<w:tab w:val="right" w:leader="dot" w:pos="${props.dotTab}"/>`
      : '') +
    (props.tabs ?? [])
      .map((t) => `<w:tab w:val="${t.val}" w:pos="${t.pos}"/>`)
      .join('');
  const pr =
    (props.keepNext ? '<w:keepNext/>' : '') +
    (tabs ? `<w:tabs>${tabs}</w:tabs>` : '') +
    `<w:spacing w:before="${props.before ?? 0}" w:after="${props.after ?? 0}" w:line="${props.line ?? 252}" w:lineRule="auto"/>` +
    (props.left !== undefined || props.hanging !== undefined
      ? `<w:ind w:left="${props.left ?? 0}"${props.hanging ? ` w:hanging="${props.hanging}"` : ''}/>`
      : '') +
    (props.align ? `<w:jc w:val="${props.align}"/>` : '');
  const runs =
    typeof content === 'string'
      ? content
        ? run(content, props.run ?? {})
        : ''
      : content.join('');
  return `<w:p><w:pPr>${pr}</w:pPr>${runs}${props.dotTab ? tab() : ''}</w:p>`;
}

/** "Label: value ……………" with the dots running to the right margin. */
export function leaderLine(
  label: string,
  value: string,
  width: number,
  extra: ParaProps = {},
): string {
  const size = extra.run?.size;
  return para(
    [
      run(label, size ? { size } : {}),
      value ? run(value, { b: true, ...(size ? { size } : {}) }) : '',
    ],
    { ...extra, dotTab: width },
  );
}

export interface Cell {
  /** Paragraphs (already built) or text. */
  readonly content: string | readonly string[];
  readonly span?: number;
  readonly align?: ParaProps['align'];
  readonly b?: boolean;
  readonly i?: boolean;
  readonly size?: number;
  readonly shade?: string;
  readonly vAlign?: 'top' | 'center' | 'bottom';
  /** A cell that spans the rows below it: `restart` on the first row, `continue` (empty content) on each row it covers. */
  readonly vMerge?: 'restart' | 'continue';
}

export interface TableOptions {
  readonly widths: readonly number[];
  readonly rows: readonly (readonly Cell[])[];
  /** Thin lines on every cell, or none. */
  readonly grid?: boolean;
  /** The first row repeats on every page; a number repeats that many rows (a head of several rows). */
  readonly header?: boolean | number;
  readonly rowHeight?: number;
  /**
   * Moves the table right by this much (twips). A table starts left of the text by its cell margin (70), so a grid that should line up
   * with the text sets 70 here and takes 140 off its widths.
   */
  readonly indent?: number;
}

export function table(options: TableOptions): string {
  const border = options.grid
    ? ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
        .map(
          (side) =>
            `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`,
        )
        .join('')
    : ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
        .map((side) => `<w:${side} w:val="nil"/>`)
        .join('');
  const total = options.widths.reduce((a, b) => a + b, 0);
  const grid = options.widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const rows = options.rows
    .map((cells, index) => {
      let column = 0;
      const tcs = cells
        .map((cell) => {
          const span = cell.span ?? 1;
          const width = options.widths
            .slice(column, column + span)
            .reduce((a, b) => a + b, 0);
          column += span;
          const paragraphs =
            typeof cell.content === 'string'
              ? para(cell.content, {
                  align: cell.align ?? 'left',
                  run: {
                    ...(cell.b ? { b: true } : {}),
                    ...(cell.i ? { i: true } : {}),
                    ...(cell.size ? { size: cell.size } : {}),
                  },
                })
              : cell.content.join('');
          return (
            `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>` +
            (span > 1 ? `<w:gridSpan w:val="${span}"/>` : '') +
            (cell.vMerge === 'restart'
              ? '<w:vMerge w:val="restart"/>'
              : cell.vMerge === 'continue'
                ? '<w:vMerge/>'
                : '') +
            (cell.shade
              ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.shade}"/>`
              : '') +
            `<w:vAlign w:val="${cell.vAlign ?? 'center'}"/></w:tcPr>${paragraphs}</w:tc>`
          );
        })
        .join('');
      const trPr =
        (options.header && index < (options.header === true ? 1 : options.header) ? '<w:tblHeader/>' : '') +
        '<w:cantSplit/>' +
        (options.rowHeight
          ? `<w:trHeight w:val="${options.rowHeight}" w:hRule="atLeast"/>`
          : '');
      return `<w:tr><w:trPr>${trPr}</w:trPr>${tcs}</w:tr>`;
    })
    .join('');
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/>${options.indent ? `<w:tblInd w:w="${options.indent}" w:type="dxa"/>` : ''}<w:tblBorders>${border}</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`
  );
}

export interface Page {
  readonly width: number;
  readonly height: number;
  readonly landscape?: boolean;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** Twips. */
export const A4: Page = {
  width: 11906,
  height: 16838,
  top: 850,
  right: 850,
  bottom: 850,
  left: 1418,
};
export const A5_LANDSCAPE: Page = {
  width: 11906,
  height: 8391,
  landscape: true,
  top: 567,
  right: 680,
  bottom: 567,
  left: 850,
};

const CONTENT_TYPES_DOCX = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

const styles = (size: number): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}" w:eastAsia="${FONT}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="vi-VN" w:eastAsia="vi-VN" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;

/**
 * A paragraph holding a picture that Carbone replaces: the picture is a one-pixel placeholder whose alternative text is the tag, and
 * the tag's value (a `data:image/...;base64,` text) takes its place at the size given here (in EMU, 360000 to the centimetre).
 */
export function imagePara(
  tag: string,
  id: number,
  size: { readonly width: number; readonly height: number },
  align: 'left' | 'center' | 'right' = 'left',
): string {
  const picture = `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${size.width}" cy="${size.height}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${esc(tag)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPic"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${size.width}" cy="${size.height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="${align}"/></w:pPr><w:r>${picture}</w:r></w:p>`;
}

/** A one-pixel PNG: what a placeholder picture holds until Carbone puts the real one in. */
const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export async function docx(
  body: readonly string[],
  page: Page,
  size = 26,
): Promise<Buffer> {
  const pictures = body.some((part) => part.includes('r:embed="rIdPic"'));
  const sect =
    `<w:sectPr><w:pgSz w:w="${page.width}" w:h="${page.height}"${page.landscape ? ' w:orient="landscape"' : ''}/>` +
    `<w:pgMar w:top="${page.top}" w:right="${page.right}" w:bottom="${page.bottom}" w:left="${page.left}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"${pictures ? ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"' : ''}><w:body>${body.join('')}${sect}</w:body></w:document>`;
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    pictures
      ? CONTENT_TYPES_DOCX.replace(
          '<Default Extension="xml"',
          '<Default Extension="png" ContentType="image/png"/><Default Extension="xml"',
        )
      : CONTENT_TYPES_DOCX,
  );
  zip.file('_rels/.rels', RELS);
  zip.file('word/document.xml', document);
  zip.file('word/styles.xml', styles(size));
  zip.file(
    'word/_rels/document.xml.rels',
    pictures
      ? DOC_RELS.replace(
          '</Relationships>',
          '<Relationship Id="rIdPic" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/placeholder.png"/></Relationships>',
        )
      : DOC_RELS,
  );
  if (pictures) zip.file('word/media/placeholder.png', PLACEHOLDER_PNG);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ------------------------------------------------------------------ XLSX

export interface XStyle {
  readonly b?: boolean;
  readonly i?: boolean;
  readonly size?: number;
  readonly align?: 'left' | 'center' | 'right';
  readonly valign?: 'top' | 'center';
  readonly wrap?: boolean;
  readonly border?: boolean;
  readonly shade?: string;
  readonly indent?: number;
  readonly numFmt?: string;
}

export interface XCell {
  readonly v?: string | number;
  readonly s?: string;
  /** Spans this many columns (merged). */
  readonly span?: number;
}

export interface XRow {
  readonly cells: readonly XCell[];
  readonly height?: number;
}

export interface XSheet {
  readonly name: string;
  readonly widths: readonly number[];
  readonly rows: readonly XRow[];
  readonly styles: Readonly<Record<string, XStyle>>;
  readonly landscape?: boolean;
  /** Rows (1-based, inclusive) that repeat on every printed page. */
  readonly titleRows?: readonly [number, number];
}

const colName = (index: number): string => {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

export async function xlsx(sheet: XSheet): Promise<Buffer> {
  const names = Object.keys(sheet.styles);
  const fonts: string[] = [];
  const fills: string[] = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ];
  const borders: string[] = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>',
  ];
  const numFmts = new Map<string, number>();
  const xfs: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  ];
  const index = new Map<string, number>();
  for (const name of names) {
    const s = sheet.styles[name]!;
    const font = `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}<sz val="${s.size ?? 11}"/><name val="${FONT}"/><family val="1"/></font>`;
    let fontId = fonts.indexOf(font);
    if (fontId < 0) fontId = fonts.push(font) - 1;
    let fillId = 0;
    if (s.shade) {
      const fill = `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.shade}"/><bgColor indexed="64"/></patternFill></fill>`;
      fillId = fills.indexOf(fill);
      if (fillId < 0) fillId = fills.push(fill) - 1;
    }
    let numId = 0;
    if (s.numFmt) {
      if (!numFmts.has(s.numFmt)) numFmts.set(s.numFmt, 164 + numFmts.size);
      numId = numFmts.get(s.numFmt)!;
    }
    const alignment = `<alignment horizontal="${s.align ?? 'left'}" vertical="${s.valign ?? 'center'}"${s.wrap ? ' wrapText="1"' : ''}${s.indent ? ` indent="${s.indent}"` : ''}/>`;
    index.set(
      name,
      xfs.push(
        `<xf numFmtId="${numId}" fontId="${fontId}" fillId="${fillId}" borderId="${s.border ? 1 : 0}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${numId ? ' applyNumberFormat="1"' : ''}>${alignment}</xf>`,
      ) - 1,
    );
  }
  if (!fonts.length)
    fonts.push(`<font><sz val="11"/><name val="${FONT}"/><family val="1"/></font>`);
  // Font 0 is the default of the workbook.
  fonts.unshift(`<font><sz val="11"/><name val="${FONT}"/><family val="1"/></font>`);
  // Style fonts were numbered before the default was put first: shift them.
  const shifted = xfs.map((xf, at) =>
    at === 0 ? xf : xf.replace(/fontId="(\d+)"/, (_m, id) => `fontId="${Number(id) + 1}"`),
  );
  const numFmtXml = [...numFmts.entries()]
    .map(([code, id]) => `<numFmt numFmtId="${id}" formatCode="${esc(code)}"/>`)
    .join('');
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmtXml ? `<numFmts count="${numFmts.size}">${numFmtXml}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${shifted.length}">${shifted.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  const strings: string[] = [];
  const stringId = new Map<string, number>();
  const sst = (text: string): number => {
    let id = stringId.get(text);
    if (id === undefined) {
      id = strings.push(text) - 1;
      stringId.set(text, id);
    }
    return id;
  };
  const merges: string[] = [];
  const rowsXml = sheet.rows
    .map((row, at) => {
      const r = at + 1;
      let column = 0;
      const cells = row.cells
        .map((cell) => {
          const ref = `${colName(column)}${r}`;
          const style = cell.s ? (index.get(cell.s) ?? 0) : 0;
          const span = cell.span ?? 1;
          if (span > 1) {
            merges.push(`${ref}:${colName(column + span - 1)}${r}`);
          }
          // Cells a merge covers still carry the style so the border is complete.
          const filler = Array.from({ length: span - 1 }, (_x, k) =>
            `<c r="${colName(column + 1 + k)}${r}" s="${style}"/>`,
          ).join('');
          column += span;
          if (cell.v === undefined || cell.v === '')
            return `<c r="${ref}" s="${style}"/>${filler}`;
          if (typeof cell.v === 'number')
            return `<c r="${ref}" s="${style}"><v>${cell.v}</v></c>${filler}`;
          return `<c r="${ref}" s="${style}" t="s"><v>${sst(cell.v)}</v></c>${filler}`;
        })
        .join('');
      return `<row r="${r}"${row.height ? ` ht="${row.height}" customHeight="1"` : ''}>${cells}</row>`;
    })
    .join('');
  const cols = sheet.widths
    .map((w, at) => `<col min="${at + 1}" max="${at + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rowsXml}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.59" right="0.39" top="0.59" bottom="0.59" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sheet.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const sstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`;
  const defined = sheet.titleRows
    ? `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${esc(sheet.name)}'!$${sheet.titleRows[0]}:$${sheet.titleRows[1]}</definedName></definedNames>`
    : '';
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheet.name)}" sheetId="1" r:id="rId1"/></sheets>${defined}</workbook>`;
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  );
  zip.file('xl/workbook.xml', workbook);
  zip.file('xl/worksheets/sheet1.xml', sheetXml);
  zip.file('xl/styles.xml', stylesXml);
  zip.file('xl/sharedStrings.xml', sstXml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
