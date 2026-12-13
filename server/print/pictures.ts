import JSZip from 'jszip';

/**
 * Pictures from data on a Word template. Carbone's community edition (pinned 3.2.3) cannot put a picture from data: the
 * placeholder picture of a template keeps its 1x1 pixel and only the tag in its `descr` is filled (checked 2026-12-12 with
 * `pdfimages -list`). So the engine fills the template as before and this step, which runs on the filled file, puts the
 * real picture in place of each placeholder whose `descr` now holds a data URL (docs/design/lam-lai-chung-tu.md, mục 4.3).
 * A template author marks a placeholder the same way as before: a picture whose alt text is `{d.letterHeadImage}`.
 * Pictures that carry no data URL are left alone, so a template without them is returned untouched.
 */

const EMU_PER_PIXEL = 9525;
/** The width a picture gets when the letter head names no size: 6 cm, the width the shipped templates reserve. */
const DEFAULT_WIDTH = 2160000;
const MAX_HEIGHT = 1440000;

interface Picture {
  readonly extension: 'png' | 'jpg' | 'gif';
  readonly contentType: string;
  readonly bytes: Buffer;
  readonly width: number;
  readonly height: number;
}

/** The size in pixels of a PNG, JPEG or GIF, or `undefined` when the bytes are none of them. */
export function pictureSize(
  bytes: Buffer,
):
  | { extension: Picture['extension']; width: number; height: number }
  | undefined {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47)
    return {
      extension: 'png',
      width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20),
    };
  if (bytes.length > 10 && bytes.toString('latin1', 0, 3) === 'GIF')
    return {
      extension: 'gif',
      width: bytes.readUInt16LE(6),
      height: bytes.readUInt16LE(8),
    };
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) return undefined;
      const marker = bytes[offset + 1] as number;
      const length = bytes.readUInt16BE(offset + 2);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      )
        return {
          extension: 'jpg',
          height: bytes.readUInt16BE(offset + 5),
          width: bytes.readUInt16BE(offset + 7),
        };
      offset += 2 + length;
    }
  }
  return undefined;
}

const CONTENT_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
} as const;

function decode(url: string): Picture | undefined {
  const match = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=\s]+)$/u.exec(url);
  if (!match?.[1]) return undefined;
  const bytes = Buffer.from(match[1], 'base64');
  const size = pictureSize(bytes);
  if (!size || !size.width || !size.height) return undefined;
  return {
    ...size,
    contentType: CONTENT_TYPES[size.extension],
    bytes,
  };
}

/** The size in EMU: the letter head's width and height in pixels when it names them, else 6 cm wide in the picture's shape. */
export function pictureExtent(
  picture: { width: number; height: number },
  named: { width?: number; height?: number },
): { cx: number; cy: number } {
  const shape = picture.height / picture.width;
  if (named.width && named.height)
    return {
      cx: Math.round(named.width * EMU_PER_PIXEL),
      cy: Math.round(named.height * EMU_PER_PIXEL),
    };
  if (named.width)
    return {
      cx: Math.round(named.width * EMU_PER_PIXEL),
      cy: Math.round(named.width * EMU_PER_PIXEL * shape),
    };
  if (named.height)
    return {
      cx: Math.round((named.height * EMU_PER_PIXEL) / shape),
      cy: Math.round(named.height * EMU_PER_PIXEL),
    };
  const cy = Math.min(Math.round(DEFAULT_WIDTH * shape), MAX_HEIGHT);
  return { cx: Math.round(cy / shape), cy };
}

const unescapeXml = (value: string): string =>
  value
    .replace(/&amp;/gu, '&')
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>');

/**
 * Puts the pictures in a filled Word file. `sizes` is the pixel size each picture asks for, keyed by the picture's id in the
 * template (`wp:docPr id`); a missing key means "natural shape, 6 cm wide".
 */
export async function placePictures(
  filled: Buffer,
  sizes: Readonly<Record<string, { width?: number; height?: number }>> = {},
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(filled);
  const documentFile = zip.file('word/document.xml');
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (!documentFile || !relsFile) return filled;
  let document = await documentFile.async('string');
  if (!/descr="data:image\//u.test(document)) return filled;
  let rels = await relsFile.async('string');
  let types = await zip.file('[Content_Types].xml')?.async('string');
  let changed = false;
  const drawing =
    /<w:drawing>(?:(?!<\/w:drawing>)[\s\S])*?<wp:docPr id="(\d+)"[^>]*? descr="(data:image\/[^"]*)"[^>]*\/>[\s\S]*?<\/w:drawing>/gu;
  const found = [...document.matchAll(drawing)];
  for (const match of found) {
    const [whole, id, descr] = match as unknown as [string, string, string];
    const picture = decode(unescapeXml(descr));
    let replacement: string;
    if (picture) {
      const relation = `rIdPicture${id}`;
      const target = `media/picture${id}.${picture.extension}`;
      zip.file(`word/${target}`, picture.bytes);
      rels = rels.replace(
        '</Relationships>',
        `<Relationship Id="${relation}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/></Relationships>`,
      );
      if (types && !types.includes(`Extension="${picture.extension}"`))
        types = types.replace(
          '<Default ',
          `<Default Extension="${picture.extension}" ContentType="${picture.contentType}"/><Default `,
        );
      const { cx, cy } = pictureExtent(picture, sizes[id] ?? {});
      replacement = whole
        .replace(/r:embed="[^"]*"/u, `r:embed="${relation}"`)
        .replace(/ descr="data:image\/[^"]*"/u, ' descr=""')
        .replace(
          /<wp:extent cx="\d+" cy="\d+"\/>/u,
          `<wp:extent cx="${cx}" cy="${cy}"/>`,
        )
        .replace(
          /<a:ext cx="\d+" cy="\d+"\/>/u,
          `<a:ext cx="${cx}" cy="${cy}"/>`,
        );
    } else {
      // A value that is not a picture the converter can draw: show nothing rather than a 1 pixel dot or a long text.
      replacement = '';
    }
    document = document.replace(whole, replacement);
    changed = true;
  }
  if (!changed) return filled;
  zip.file('word/document.xml', document);
  zip.file('word/_rels/document.xml.rels', rels);
  if (types) zip.file('[Content_Types].xml', types);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

const num = (value: unknown): number | undefined => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

/** The sizes a record's data asks for: the invoice's letter head header (picture 101) and footer (picture 102). */
export function pictureSizes(
  data: unknown,
): Record<string, { width?: number; height?: number }> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const row = data as Record<string, unknown>;
  const size = (prefix: string) => {
    const width = num(row[`${prefix}Width`]);
    const height = num(row[`${prefix}Height`]);
    return { ...(width ? { width } : {}), ...(height ? { height } : {}) };
  };
  return {
    '101': size('letterHeadImage'),
    '102': size('letterHeadFooterImage'),
  };
}
