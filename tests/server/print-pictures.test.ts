// @vitest-environment node
import JSZip from 'jszip';
import { expect, test } from 'vitest';

import {
  pictureExtent,
  pictureSize,
  pictureSizes,
  placePictures,
} from '../../server/print/pictures.js';

// A 2 x 1 pixel PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
);

const drawing = (id: number, descr: string) =>
  `<w:drawing><wp:inline><wp:extent cx="9525" cy="9525"/><wp:docPr id="${id}" name="Picture" descr="${descr}"/>` +
  `<a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId9"/></pic:blipFill>` +
  `<pic:spPr><a:xfrm><a:ext cx="9525" cy="9525"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;

async function word(document: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<Types><Default Extension="xml" ContentType="application/xml"/></Types>',
  );
  zip.file(
    'word/document.xml',
    `<w:document><w:body>${document}</w:body></w:document>`,
  );
  zip.file('word/_rels/document.xml.rels', '<Relationships></Relationships>');
  return zip.generateAsync({ type: 'nodebuffer' });
}

const read = async (buffer: Buffer, name: string) =>
  (await (await JSZip.loadAsync(buffer)).file(name)?.async('string')) ?? '';

test('reads the size of a PNG and refuses bytes that are no picture', () => {
  expect(pictureSize(PNG)).toEqual({ extension: 'png', width: 2, height: 1 });
  expect(
    pictureSize(Buffer.from('not a picture at all, just text')),
  ).toBeUndefined();
});

test('keeps the picture shape when only one side is named and the default is 6 cm wide', () => {
  expect(pictureExtent({ width: 2, height: 1 }, { width: 100 })).toEqual({
    cx: 100 * 9525,
    cy: 50 * 9525,
  });
  expect(
    pictureExtent({ width: 2, height: 1 }, { width: 100, height: 20 }),
  ).toEqual({
    cx: 100 * 9525,
    cy: 20 * 9525,
  });
  const natural = pictureExtent({ width: 2, height: 1 }, {});
  expect(natural.cx).toBe(2 * natural.cy);
});

test('puts the real picture in place of a placeholder whose alt text is a data URL', async () => {
  const url = `data:image/png;base64,${PNG.toString('base64')}`;
  const filled = await word(drawing(101, url));
  const placed = await placePictures(filled, {
    '101': { width: 80, height: 40 },
  });
  const zip = await JSZip.loadAsync(placed);
  expect(zip.file('word/media/picture101.png')).not.toBeNull();
  const document = await read(placed, 'word/document.xml');
  expect(document).toContain('r:embed="rIdPicture101"');
  expect(document).toContain(
    `<wp:extent cx="${80 * 9525}" cy="${40 * 9525}"/>`,
  );
  expect(document).not.toContain('data:image');
  expect(await read(placed, 'word/_rels/document.xml.rels')).toContain(
    'Target="media/picture101.png"',
  );
  expect(await read(placed, '[Content_Types].xml')).toContain(
    'Extension="png"',
  );
});

test('returns a file without picture placeholders untouched, and drops a value that is no picture', async () => {
  const plain = await word('<w:p/>');
  expect(await placePictures(plain)).toBe(plain);
  const broken = await word(drawing(102, 'data:image/png;base64,AAAA'));
  const cleaned = await read(await placePictures(broken), 'word/document.xml');
  expect(cleaned).not.toContain('<w:drawing>');
});

test('reads the sizes an invoice asks for from its data', () => {
  expect(
    pictureSizes({
      letterHeadImageWidth: 120,
      letterHeadImageHeight: '40',
      letterHeadFooterImageWidth: 0,
    }),
  ).toEqual({
    '101': { width: 120, height: 40 },
    '102': {},
  });
  expect(pictureSizes(undefined)).toEqual({});
});
