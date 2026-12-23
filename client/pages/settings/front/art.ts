/**
 * The drawings of the front page of System settings, carried over shape for shape from the approved sketch
 * (storage/ui-workflow/qt-bo-o/cu/k33.py, k33_vo.py). Each returns SVG markup made of numbers and `house.css` colours
 * only, never anything a person typed, so it may be set as inner markup.
 */

export type ModulePalette =
  'buy' | 'sales' | 'stock' | 'mfg' | 'asset' | 'acc' | 'set';

interface Palette {
  readonly D: string;
  readonly M: string;
  readonly M2: string;
  readonly L: string;
  readonly P: string;
}

const palette = (name: ModulePalette): Palette => {
  const prefix = name === 'set' ? '--h' : `--m-${name}`;
  return {
    D: `var(${prefix}-D)`,
    M: `var(${prefix}-M)`,
    M2: `var(${prefix}-M2)`,
    L: `var(${prefix}-L)`,
    P: `var(${prefix}-P)`,
  };
};

const A = 'var(--h-a)';
const A2 = 'var(--h-a2)';
const A3 = 'var(--h-a3)';
const W = 'var(--h-w)';
const N = 'var(--h-night)';

const sh = (cx: number, w: number, y = 88): string =>
  `<ellipse cx="${cx}" cy="${y}" rx="${w}" ry="4" fill="var(--h-ink)" opacity=".07"/>`;

/** A 96 box picture placed inside another drawing. */
export interface Picture {
  readonly box: number;
  readonly body: string;
}

const pic = (body: string, box = 96): Picture => ({ box, body });

export const svgAt = (
  picture: Picture,
  x: number,
  y: number,
  size: number,
): string =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 ${picture.box} ${picture.box}" fill="none" stroke-linejoin="round" stroke-linecap="round">${picture.body}</svg>`;

function basket(p: Palette): Picture {
  return pic(
    sh(48, 36) +
      `<rect x="24" y="22" width="24" height="26" rx="2" fill="${A2}"/><rect x="33" y="22" width="6" height="12" fill="${W}" opacity=".7"/><rect x="50" y="29" width="22" height="20" rx="2" fill="${A3}"/><rect x="58" y="29" width="6" height="9" fill="${W}" opacity=".6"/>` +
      `<path d="M20 44L33 14M76 44L63 14" stroke="${W}" stroke-width="11"/><path d="M20 44L33 14M76 44L63 14" stroke="${p.D}" stroke-width="5.500"/>` +
      `<path d="M12 50h72l-7 30a7 7 0 0 1-7 5.500H26A7 7 0 0 1 19 80z" fill="${p.M}"/><path d="M17 72l2 8a7 7 0 0 0 7 5.500h44a7 7 0 0 0 7-5.500l2-8z" fill="${p.D}" opacity=".22"/><rect x="7" y="42" width="82" height="12" rx="5" fill="${p.M2}"/>` +
      `<path d="M33 62l2 14M48 62v14M63 62l-2 14" stroke="${W}" stroke-width="4.500" opacity=".9"/>`,
  );
}

function truck(p: Palette): Picture {
  return pic(
    sh(48, 42, 82) +
      `<path d="M5 26a6 6 0 0 1 6-6h42a6 6 0 0 1 6 6v44H5z" fill="${p.M}"/><path d="M5 60h54v10H5z" fill="${p.D}" opacity=".25"/><path d="M11 20h42a6 6 0 0 1 6 6v1H5v-1a6 6 0 0 1 6-6z" fill="${p.M2}"/>` +
      `<rect x="13" y="33" width="38" height="25" rx="3" fill="${p.P}"/><rect x="17" y="41" width="15" height="17" rx="1.500" fill="${A2}"/><rect x="22.500" y="41" width="4" height="7" fill="${W}" opacity=".7"/><rect x="34" y="46" width="13" height="12" rx="1.500" fill="${A3}"/><rect x="38.500" y="46" width="4" height="5" fill="${W}" opacity=".6"/>` +
      `<path d="M62 34h13a6 6 0 0 1 4.800 2.400L90 50a6 6 0 0 1 1.200 3.600V66a4 4 0 0 1-4 4H62z" fill="${p.D}"/><path d="M67 40h7.500a2 2 0 0 1 1.600.8L83 50.500H67z" fill="${p.P}"/><rect x="85" y="58" width="6" height="5" rx="1.500" fill="${A}"/>` +
      `<rect x="57" y="62" width="7" height="8" fill="${N}"/><circle cx="23" cy="71" r="9.500" fill="${N}"/><circle cx="23" cy="71" r="4" fill="${W}"/><circle cx="75" cy="71" r="9.500" fill="${N}"/><circle cx="75" cy="71" r="4" fill="${W}"/>`,
  );
}

const carton = (
  x: number,
  floor: number,
  w: number,
  h: number,
  c = A2,
): string =>
  `<rect x="${x}" y="${floor - h}" width="${w}" height="${h}" rx="1.500" fill="${c}"/><rect x="${x + w / 2 - 2.5}" y="${floor - h}" width="5" height="${h * 0.42}" fill="${W}" opacity=".65"/>`;

function warehouse(p: Palette): Picture {
  return pic(
    sh(48, 42) +
      `<path d="M12 40h72v45H12z" fill="${p.P}"/><path d="M12 40h7v45h-7zM77 40h7v45h-7z" fill="${p.D}"/><path d="M24 58h48v4H24zM24 81h48v4H24z" fill="${p.M}"/>` +
      carton(28, 58, 15, 13) +
      carton(50, 58, 18, 16, A3) +
      carton(27, 81, 19, 17, A3) +
      carton(49, 81, 19, 15) +
      `<path d="M7 42L48 18l41 24" stroke="${p.D}" stroke-width="10"/><path d="M7 38L48 14l41 24" stroke="${p.M}" stroke-width="8"/>`,
  );
}

function factory(p: Palette): Picture {
  return pic(
    sh(48, 40) +
      `<path d="M14 26h11l3 34H11z" fill="${p.D}"/><path d="M8 50l22-14v14l22-14v14l22-14v14h8a5 5 0 0 1 5 5v24a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6z" fill="${p.M}"/><path d="M8 74v5a6 6 0 0 0 6 6h67a6 6 0 0 0 6-6v-5z" fill="${p.D}" opacity=".25"/>` +
      `<rect x="19" y="58" width="11" height="10" rx="2" fill="var(--h-lamp-window)"/><rect x="37" y="58" width="11" height="10" rx="2" fill="var(--h-lamp-window)"/><rect x="57" y="58" width="19" height="27" rx="2.500" fill="${p.P}"/><path d="M57 65h19M57 72h19" stroke="${p.L}" stroke-width="2.500"/><path d="M19 17c0-6 8-4 8-10" stroke="${p.L}" stroke-width="4"/>`,
  );
}

/** The machine of the Tài sản room, drawn in a 64 box. */
function machine(): Picture {
  return pic(
    '<rect x="7" y="13" width="50" height="37" rx="4" fill="var(--h-cnc-body)"/><rect x="12" y="18" width="28" height="24" rx="2" fill="var(--h-cnc-screen)"/><rect x="44" y="18" width="9" height="15" rx="2" fill="var(--h-cnc-panel)"/><path d="M46 21h5M46 24h5" stroke="var(--h-cnc-light)" stroke-width="1.800"/><path d="M23 18h6v9l-3 5-3-5z" fill="var(--h-violet)"/><path d="M15 38h22" stroke="var(--h-cnc-body)" stroke-width="4"/><path d="M12 50v5M52 50v5" stroke="var(--h-cnc-panel)" stroke-width="5"/>',
    64,
  );
}

const coin = (cx: number, cy: number, r: number): string =>
  `<circle cx="${cx}" cy="${cy + 2.5}" r="${r}" fill="${A3}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${A2}"/><circle cx="${cx}" cy="${cy}" r="${r - 4}" fill="${A}"/>` +
  `<text x="${cx}" y="${cy + r * 0.36}" font-size="${r * 1.12}" font-weight="750" fill="var(--h-coin)" text-anchor="middle">đ</text>`;

/** The Kế toán room of a full installation: the invoice of the sketch set. */
function invoice(p: Palette): Picture {
  return pic(
    sh(44, 30) +
      `<path d="M17 14l6-5 6 5 6-5 6 5 6-5 6 5 6-5 6 5v66l-6 5-6-5-6 5-6-5-6 5-6-5-6 5-6-5-6 5z" fill="${W}" stroke="${p.L}" stroke-width="2.500"/><rect x="26" y="23" width="30" height="8" rx="3" fill="${p.M}"/>` +
      `<path d="M27 42h14M27 52h10M27 62h12" stroke="${p.L}" stroke-width="4"/><path d="M50 42h6M50 52h6" stroke="${p.M2}" stroke-width="4"/>` +
      coin(68, 68, 17),
  );
}

/** The subsystems of the top floor: the picture, and the part of its box that is drawn (top, bottom). */
export const MODULE_ART = {
  accounting: { palette: 'acc', draw: invoice, top: 9, bottom: 88 },
  purchasing: { palette: 'buy', draw: basket, top: 14, bottom: 86 },
  sales: { palette: 'sales', draw: truck, top: 20, bottom: 81 },
  stock: { palette: 'stock', draw: warehouse, top: 9, bottom: 86 },
  manufacturing: { palette: 'mfg', draw: factory, top: 8, bottom: 86 },
  fixedAssets: {
    palette: 'asset',
    draw: machine as (p: Palette) => Picture,
    top: 13,
    bottom: 55,
  },
} as const;

export type ModuleArtKey = keyof typeof MODULE_ART;

/** The picture standing on the floor at `floor`, its drawn part exactly `height` high, centred on `cx`. */
export function standing(
  key: ModuleArtKey,
  cx: number,
  floor: number,
  height: number,
): string {
  const { palette: name, draw, top, bottom } = MODULE_ART[key];
  const picture = draw(palette(name));
  const box = picture.box;
  const size = (height * box) / (bottom - top);
  const round = (n: number) => Math.round(n * 10) / 10;
  return svgAt(
    picture,
    round(cx - size / 2),
    round(floor - (bottom * size) / box),
    round(size),
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The four rooms of the ground floor, drawn with their floor at y = 0 and centred on x = 0.
// ---------------------------------------------------------------------------------------------------------------------

export interface RoomState {
  /** Accounts, of which one, two or three or more take a seat; 0 leaves every seat empty. */
  readonly people: number;
  /** Whether the company has a telephone number; dashed without one. */
  readonly phone: boolean;
}

const dash = (d = '5 5'): string =>
  `fill="${W}" fill-opacity="var(--h-dop)" stroke="var(--h-ln)" stroke-width="2" stroke-dasharray="${d}"`;

const desk = (x: number, w: number, h = 42): string =>
  `<rect x="${x}" y="${-h}" width="${w}" height="6" rx="2" fill="var(--h-D)"/><path d="M${x + 7} ${6 - h}V0M${x + w - 7} ${6 - h}V0" stroke="var(--h-D)" stroke-width="4.500" stroke-linecap="butt"/>`;

function companyRoom(state: RoomState): string {
  let b =
    `<rect x="-112" y="-98" width="56" height="98" rx="4" fill="var(--h-M2)"/><path d="M-112-65h56M-112-33h56" stroke="${W}" stroke-width="3"/><path d="M-91-82h14M-91-49h14M-91-17h14" stroke="var(--h-D)" stroke-width="4.500"/>` +
    `<rect x="-32" y="-116" width="60" height="46" rx="3" fill="${W}" stroke="${A3}" stroke-width="4.500"/><path d="M-22-103h40M-22-94h40M-22-84h20" stroke="var(--h-L)" stroke-width="4"/><circle cx="13" cy="-82" r="6" fill="${A2}"/>`;
  b +=
    desk(-40, 150) +
    '<path d="M-28-43v-9h38v9zM-25-53v-8h31v8z" fill="var(--h-L)" stroke="var(--h-M)" stroke-width="2"/>';
  const body = 'M52-58h34l7 15H45z';
  const tube =
    'M46-62v-3c0-13 46-13 46 0v3a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-3H58v3a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2z';
  if (state.phone)
    return (
      b +
      `<g data-part="phone"><path d="${body}" fill="var(--h-M)"/><path d="${tube}" fill="var(--h-D)"/><circle cx="69" cy="-50.500" r="4.500" fill="${W}"/></g>`
    );
  const d = dash('4 3.500');
  return `${b}<g data-part="phone-missing"><path d="${body}" ${d}/><path d="${tube}" ${d}/></g>`;
}

function peopleRoom(state: RoomState): string {
  let b = '';
  [-78, 0, 78].forEach((x, index) => {
    const taken = index < state.people;
    if (taken) {
      const c = ['var(--h-M)', 'var(--h-teal)', 'var(--h-violet)'][index];
      b += `<g data-part="person"><circle cx="${x}" cy="-85" r="14.500" fill="${A2}"/><path d="M${x - 27}-38c0-20 11-30 27-30s27 10 27 30z" fill="${c}"/><path d="M${x - 7}-68l7 9 7-9" stroke="${W}" stroke-width="4"/></g>`;
    } else {
      const d = dash();
      b += `<g data-part="seat"><circle cx="${x}" cy="-85" r="13.500" ${d}/><path d="M${x - 26}-43c0-17 11-24.500 26-24.500s26 7.500 26 24.500" ${d}/></g>`;
    }
    b += desk(x - 33, 66);
    if (taken)
      b += `<rect x="${x + 7}" y="-67" width="30" height="20" rx="3" fill="var(--h-steel)"/><rect x="${x + 10}" y="-64" width="24" height="14" rx="1.500" fill="var(--h-L)"/><path d="M${x + 22}-47v4M${x + 15}-43h14" stroke="var(--h-steel)" stroke-width="3.500" stroke-linecap="butt"/>`;
  });
  return b;
}

function paperRoom(): string {
  const D = 'var(--h-D)';
  const L = 'var(--h-L)';
  let b = `<path d="M-112-100h108M-112-50h108" stroke="${D}" stroke-width="5.500" stroke-linecap="butt"/><path d="M-108-110V0M-8-110V0" stroke="${D}" stroke-width="4.500" stroke-linecap="butt"/>`;
  ['blue', 'orange', 'teal', 'amber', 'violet'].forEach((c, i) => {
    b += `<rect x="${-101 + i * 17.6}" y="-92" width="15" height="39" rx="2" fill="var(--h-${c})"/><rect x="${-98 + i * 17.6}" y="-84" width="9" height="11" rx="1" fill="${W}"/>`;
  });
  for (let i = 0; i < 4; i += 1)
    b += `<rect x="-100" y="${-10 - i * 9}" width="${43 - (i % 2) * 4}" height="7" rx="1" fill="${i % 2 ? L : W}" stroke="var(--h-ln)" stroke-width="1.500"/>`;
  b += `<rect x="-48" y="-33" width="34" height="33" rx="3" fill="${A2}"/><path d="M-48-24v-6a3 3 0 0 1 3-3h28a3 3 0 0 1 3 3v6z" fill="${A3}"/>`;
  b += `<rect x="34" y="-108" width="56" height="34" rx="2" fill="${W}" stroke="var(--h-ln)" stroke-width="2"/><path d="M43-98h24M43-89h38" stroke="${L}" stroke-width="4"/>`;
  b += `<rect x="24" y="-33" width="76" height="33" fill="var(--h-M)"/><path d="M24-16h76" stroke="${D}" stroke-width="3" opacity=".45"/><rect x="14" y="-80" width="96" height="48" rx="7" fill="var(--h-M2)"/><path d="M14-64v-9a7 7 0 0 1 7-7h82a7 7 0 0 1 7 7v9z" fill="${D}"/><circle cx="97" cy="-72" r="3.200" fill="var(--h-led)"/>`;
  return `${b}<path d="M29-53h66l5 36H24z" fill="${W}" stroke="var(--h-ln)" stroke-width="2"/><rect x="36" y="-46" width="13" height="8" rx="1.500" fill="var(--h-M)"/><path d="M55-43h32M36-32h51M35-24h34" stroke="${L}" stroke-width="3.500"/>`;
}

function serverRoom(): string {
  const s = 'var(--h-steel)';
  let b = '';
  for (const x of [8, 62]) {
    b += `<rect x="${x}" y="-110" width="48" height="110" rx="5" fill="${s}"/>`;
    for (let j = 0; j < 5; j += 1)
      b += `<rect x="${x + 6}" y="${-103 + j * 20}" width="36" height="14" rx="2.500" fill="var(--h-slot)"/><circle cx="${x + 35}" cy="${-96 + j * 20}" r="2.600" fill="var(--h-led)"/><path d="M${x + 12} ${-96 + j * 20}h12" stroke="var(--h-L)" stroke-width="2.600"/>`;
  }
  b +=
    `<path d="M32-110v-9h54v9" stroke="${s}" stroke-width="5"/>` +
    desk(-112, 108);
  return `${b}<rect x="-98" y="-106" width="80" height="51" rx="5" fill="${s}"/><rect x="-92" y="-100" width="68" height="39" rx="2" fill="${W}"/><path d="M-87-80h14l5-11 9 21 8-15 4 5h18" stroke="var(--h-good)" stroke-width="3.500"/><path d="M-58-55v9M-73-44h30" stroke="${s}" stroke-width="5" stroke-linecap="butt"/>`;
}

export type RoomKey = 'company' | 'people' | 'documents' | 'server';

/** Each room's picture and where its lamp hangs. */
export const ROOMS: Readonly<
  Record<RoomKey, { draw: (state: RoomState) => string; lamp: number }>
> = {
  company: { draw: companyRoom, lamp: 72 },
  people: { draw: peopleRoom, lamp: 0 },
  documents: { draw: paperRoom, lamp: 5 },
  server: { draw: serverRoom, lamp: -58 },
};

export const lamp = (x: number, y: number, k = 1): string =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 0v10" stroke="var(--h-D)" stroke-width="2.500"/><path d="M-12 20a12 11 0 0 1 24 0z" fill="${A2}"/></g>`;

/** A 110 by 60 cloud, top left corner at (0, 0). */
export const CLOUD =
  'M24 60a23.500 23.500 0 0 1-2-47C29-5 60-8 70 11c18-6 34 5 32 19 12 5 11 30-8 30z';

/** The default position of the company's own logo box on the signboard when there is none. */
export const noLogo = (x: number, y: number, w: number): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="32" rx="6" ${dash('4 4')}/><path d="M${x + w / 2} ${y + 10}v12M${x + w / 2 - 6} ${y + 16}h12" stroke="var(--h-M)" stroke-width="2.500"/>`;

// ---------------------------------------------------------------------------------------------------------------------
// The pictures of the jobs
// ---------------------------------------------------------------------------------------------------------------------

export type JobArt =
  | 'backup'
  | 'disk'
  | 'warn'
  | 'role'
  | 'addPeople'
  | 'letter'
  | 'list'
  | 'people';

const people = (p: Palette, ring: string): string =>
  sh(48, 36) +
  `<circle cx="64" cy="34" r="13" fill="${p.L}"/><path d="M44 82c0-16 8-27 20-27s22 10 22 27z" fill="${p.L}"/><circle cx="38" cy="32" r="18" fill="${ring}"/><circle cx="38" cy="32" r="15" fill="${A2}"/><path d="M8 86c0-20 12-33 30-33s30 13 30 33z" fill="${ring}"/><path d="M11 86c0-18 11-30 27-30s27 12 27 30z" fill="${p.M}"/><path d="M31 57l7 9 7-9" stroke="${W}" stroke-width="4"/>`;

export function jobArt(art: JobArt): string {
  const p = palette('set');
  const tint = 'var(--h-tint)';
  const body = (() => {
    switch (art) {
      case 'backup': {
        const disk = (x: number, y: number) =>
          `<path d="M${x} ${y}v15c0 4.500 10 8 22 8s22-3.500 22-8V${y}z" fill="${p.M}"/><ellipse cx="${x + 22}" cy="${y}" rx="22" ry="7.500" fill="${p.M2}"/>`;
        const copy = `<path d="M50 34v42c0 4.500 9 8 20 8s20-3.500 20-8V34" fill="${W}" stroke="var(--h-red)" stroke-width="3.500" stroke-dasharray="6 6"/><ellipse cx="70" cy="34" rx="20" ry="7" fill="${W}" stroke="var(--h-red)" stroke-width="3.500" stroke-dasharray="6 6"/>`;
        return sh(46, 36) + copy + disk(6, 62) + disk(6, 43) + disk(6, 24);
      }
      case 'role': {
        const key = `<circle cx="69" cy="66" r="21" fill="${tint}"/><circle cx="69" cy="66" r="17" fill="${A2}"/><path d="M69 55l3.300 7 7.700 1-5.600 5.300 1.400 7.700-6.800-3.700-6.800 3.700 1.400-7.700-5.600-5.300 7.700-1z" fill="${W}"/>`;
        return (
          sh(44, 30) +
          `<path d="M30 6l8 14h8l8-14" stroke="${p.D}" stroke-width="5"/><rect x="12" y="19" width="60" height="66" rx="9" fill="${p.M}"/><rect x="19" y="33" width="46" height="45" rx="4" fill="${W}"/><rect x="33" y="24" width="18" height="5" rx="2.500" fill="${W}"/><circle cx="40" cy="47" r="8" fill="${A2}"/><path d="M25 70c0-9 6-13 15-13s15 4 15 13z" fill="${p.M2}"/>` +
          key
        );
      }
      case 'addPeople':
        return `${people(p, tint)}<circle cx="74" cy="71" r="18" fill="${tint}"/><circle cx="74" cy="71" r="14.500" fill="${p.D}"/><path d="M74 64v14M67 71h14" stroke="${W}" stroke-width="4.500"/>`;
      case 'people':
        return people(p, W);
      case 'letter':
        return (
          sh(48, 38) +
          `<path d="M14 8h68a5 5 0 0 1 5 5v73H9V13a5 5 0 0 1 5-5z" fill="${W}" stroke="${p.L}" stroke-width="3"/><rect x="18" y="18" width="25" height="25" rx="4" fill="none" stroke="var(--h-ln)" stroke-width="3" stroke-dasharray="5 4.500"/>` +
          `<path d="M52 20h26" stroke="${p.M}" stroke-width="6"/><path d="M52 31h20" stroke="${p.L}" stroke-width="4.500"/><path d="M52 42h24" stroke="var(--h-ln)" stroke-width="3.500" stroke-dasharray=".1 6"/><path d="M19 54h58" stroke="${p.M2}" stroke-width="6"/><path d="M19 66h26M59 66h18M19 77h18M63 77h14" stroke="${p.L}" stroke-width="4.500"/>`
        );
      case 'list':
        return (
          sh(48, 32) +
          `<rect x="17" y="14" width="62" height="72" rx="9" fill="${p.M}"/><rect x="24" y="23" width="48" height="55" rx="4" fill="${W}"/><path d="M37 8h22a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H37a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4z" fill="${p.D}"/>` +
          `<path d="M31 39l4 4 7-8M31 57l4 4 7-8" stroke="${A2}" stroke-width="5"/><path d="M50 40h15M50 58h11" stroke="${p.L}" stroke-width="5"/>`
        );
      case 'disk':
      case 'warn': {
        const c = art === 'disk' ? 'var(--h-warn)' : 'var(--h-a3)';
        return (
          sh(48, 34) +
          `<path d="M48 14L86 82H10z" fill="${c}" stroke="${c}" stroke-width="9"/><path d="M48 38v20" stroke="${W}" stroke-width="8"/><circle cx="48" cy="71" r="4.800" fill="${W}"/>`
        );
      }
    }
  })();
  return body;
}
