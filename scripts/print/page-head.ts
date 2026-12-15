/**
 * The page head of a document print that is not a form of the Circular: the "Đầu trang khi in" of System settings, Company
 * (storage/ui-workflow/vong-3/cai-dat-5-man-v2/01-cong-ty-1440.png). The logo stands at the left; at the right the company name in
 * capitals and bold, then the tax code, the address, the phone with the email, the website; a rule closes it.
 * A line with nothing to print is not printed, its label included. A company without a logo prints the words at the left margin.
 * With the "company header" switch of the print box off the company data is empty, so nothing is printed, rule included.
 * The logo is the placeholder picture `{d.letterHeadImage}` (id 101) that `server/print/pictures.ts` replaces with the real one.
 * The forms of the Circular (01-TT, 02-TT, B01 to B09, F01) keep the head the Circular lays down and never use this.
 */
import { esc, imagePara, para, run, table } from './office.js';

/** A paragraph of one point that only holds an engine marker (`{d.x:ifEM():hideBegin}`); the engine removes it. */
const marker = (tag: string): string =>
  `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr><w:t xml:space="preserve">${esc(tag)}</w:t></w:r></w:p>`;

/** The parts between show only when the tag has something to print. */
function ifFilled(name: string, parts: readonly string[]): string[] {
  return [
    marker(`{d.${name}:ifEM():hideBegin}`),
    ...parts,
    marker(`{d.${name}:hideEnd}`),
  ];
}

const LOGO_COLUMN = 3000;
/** The picture box the sheet reserves: 18 mm high, 50 mm wide at most (EMU). The data names the picture's real size. */
const LOGO = { width: 1800000, height: 648000 };

export interface PageHeadWords {
  readonly taxId: string;
  readonly address: string;
  readonly phone: string;
  readonly email: string;
  readonly website: string;
}

export function pageHead(width: number, words: PageHeadWords): string[] {
  const small = { size: 20 };
  const labelled = (label: string, tag: string): string[] =>
    ifFilled(tag.slice(3, -1), [
      para([run(`${label}: `, small), run(tag, small)]),
    ]);
  const lines = [
    ...ifFilled('company.name', [
      para([run('{d.company.name}', { b: true, caps: true, size: 28 })], {
        after: 20,
      }),
    ]),
    ...labelled(words.taxId, '{d.company.taxId}'),
    ...labelled(words.address, '{d.company.address}'),
    // The phone and the email share one line; an empty one leaves no label and no gap behind.
    ...ifFilled('company.phone', [
      para([
        run(`${words.phone}: `, small),
        run('{d.company.phone}', small),
        run('{d.company.email:ifEM():hideBegin}', { size: 2 }),
        run(`\u2003\u2003${words.email}: `, small),
        run('{d.company.email}', small),
        run('{d.company.email:hideEnd}', { size: 2 }),
      ]),
    ]),
    marker('{d.company.phone:ifNEM():hideBegin}'),
    ...labelled(words.email, '{d.company.email}'),
    marker('{d.company.phone:hideEnd}'),
    ...labelled(words.website, '{d.company.website}'),
  ];
  const rule =
    '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="000000"/></w:pBdr><w:spacing w:before="60" w:after="160" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
  return [
    marker('{d.letterHeadImage:ifEM():hideBegin}'),
    table({
      widths: [LOGO_COLUMN, width - LOGO_COLUMN],
      rows: [
        [
          {
            content: [imagePara('{d.letterHeadImage}', 101, LOGO)],
            vAlign: 'center',
          },
          { content: lines, vAlign: 'center' },
        ],
      ],
    }),
    marker('{d.letterHeadImage:hideEnd}'),
    marker('{d.letterHeadImage:ifNEM():hideBegin}'),
    ...lines,
    marker('{d.letterHeadImage:hideEnd}'),
    ...ifFilled('company.name', [rule]),
  ];
}
