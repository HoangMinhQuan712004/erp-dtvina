/**
 * The brand colour: one base colour in, every accent the application needs out (owner, 2026-12-13; rule in
 * .agents/rules/components.md, "Brand colour"). Pure functions, no DOM, so the maths is tested without a browser.
 *
 * The rules, all WCAG 2.x:
 * - Light scheme: the accent sits on white and white text sits on the accent, so its contrast with white is at least 4.5
 *   (AA for text). A colour that fails is darkened, hue and saturation kept, and `adjusted` says so, for the page to tell the person.
 * - Dark scheme: the accent sits on the dark ground (`DARK_GROUND`), so it is lightened until it reaches 4.5 there.
 * - The text drawn on the accent is white or ink, whichever contrasts more.
 * Status colours (overdue red, warning amber, done green) are not derived here and never change with the brand.
 */

/** The page ground of the dark scheme (`--background` in client/theme/themes/default.css); the accent must read on it. */
export const DARK_GROUND = '#0b1120';
export const LIGHT_GROUND = '#ffffff';
/** The text colour drawn on a light accent in the dark scheme. */
export const INK = '#0b1120';
export const AA_TEXT = 4.5;

export type Rgb = readonly [number, number, number];
export type Hsl = readonly [number, number, number];

/** The Superb default (`--primary` of the default theme); used when the company has set no colour. */
export const DEFAULT_BRAND_COLOR = '#1d4ed8';

export function parseHex(value: string | null | undefined): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec((value ?? '').trim());
  if (!match) return null;
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Normal form of a typed code: `#rrggbb` lower case, or null. */
export function normalizeHex(value: string | null | undefined): string | null {
  const rgb = parseHex(value);
  return rgb ? toHex(rgb) : null;
}

export function luminance([r, g, b]: Rgb): number {
  const channel = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function rgbToHsl([r, g, b]: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

export function hslToRgb([h, s, l]: Hsl): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** `weight` of `a` mixed into `b` (0 = all b, 1 = all a). */
export function mix(a: Rgb, b: Rgb, weight: number): Rgb {
  return [
    a[0] * weight + b[0] * (1 - weight),
    a[1] * weight + b[1] * (1 - weight),
    a[2] * weight + b[2] * (1 - weight),
  ];
}

const WHITE: Rgb = [255, 255, 255];
const ink = parseHex(INK)!;
const darkGround = parseHex(DARK_GROUND)!;

/** Moves lightness one percent at a time (hue and saturation kept) until `ground` is at least AA away. */
function reachAa(rgb: Rgb, ground: Rgb, direction: -1 | 1): Rgb {
  const [h, s, start] = rgbToHsl(rgb);
  let l = start;
  let current = rgb;
  for (let i = 0; i < 100 && contrast(current, ground) < AA_TEXT; i += 1) {
    l = clamp(l + direction * 0.01, 0, 1);
    current = hslToRgb([h, s, l]);
  }
  return current;
}

export interface BrandScheme {
  /** `--primary` */
  primary: string;
  /** `--primary-foreground`: white or ink. */
  primaryForeground: string;
  /** `--primary-hover`: a step away from the ground. */
  primaryHover: string;
  /** `--primary-soft`: the pale wash for chips and selected rows. */
  primarySoft: string;
  /** `--ring` */
  ring: string;
}

export interface BrandPalette {
  /** The colour as the person gave it, normalised. */
  base: string;
  light: BrandScheme;
  dark: BrandScheme;
  /** Set when the light accent had to be made darker than the base to reach AA with white. */
  adjusted: null | {
    from: string;
    to: string;
    ratioBefore: number;
    ratioAfter: number;
  };
}

function foregroundFor(rgb: Rgb): string {
  return contrast(rgb, WHITE) >= contrast(rgb, ink) ? '#ffffff' : INK;
}

function scheme(
  rgb: Rgb,
  ground: Rgb,
  hoverStep: number,
  soft: number,
): BrandScheme {
  const [h, s, l] = rgbToHsl(rgb);
  return {
    primary: toHex(rgb),
    primaryForeground: foregroundFor(rgb),
    primaryHover: toHex(hslToRgb([h, s, clamp(l + hoverStep, 0, 1)])),
    primarySoft: toHex(mix(rgb, ground, soft)),
    ring: toHex(rgb),
  };
}

/** Every accent from one base colour; null when the code is not `#rrggbb`. */
export function deriveBrandPalette(
  value: string | null | undefined,
): BrandPalette | null {
  const base = parseHex(value);
  if (!base) return null;
  const lightRgb = reachAa(base, WHITE, -1);
  const darkRgb = reachAa(base, darkGround, 1);
  const changed = toHex(lightRgb) !== toHex(base);
  return {
    base: toHex(base),
    light: scheme(lightRgb, WHITE, -0.07, 0.1),
    dark: scheme(darkRgb, darkGround, 0.07, 0.2),
    adjusted: changed
      ? {
          from: toHex(base),
          to: toHex(lightRgb),
          ratioBefore: Math.round(contrast(base, WHITE) * 100) / 100,
          ratioAfter: Math.round(contrast(lightRgb, WHITE) * 100) / 100,
        }
      : null,
  };
}

const declarations = (s: BrandScheme): string =>
  `--primary:${s.primary};--primary-foreground:${s.primaryForeground};--primary-hover:${s.primaryHover};--primary-soft:${s.primarySoft};--ring:${s.ring};`;

/**
 * The stylesheet text that puts the palette on the page. `html:root[data-brand]` is one element more specific than the
 * theme selectors (`:root[data-theme]`, `:root.dark[data-theme]`), so it wins whichever theme preset is on.
 */
export function brandStyleText(palette: BrandPalette): string {
  return `html:root[data-brand]{${declarations(palette.light)}}html:root.dark[data-brand]{${declarations(palette.dark)}}`;
}

/**
 * The 3 to 5 main colours of an image, from its RGBA pixels (a small canvas read). Transparent pixels, near white, near
 * black and greys are left out; a logo with none of those colours gives an empty list and the default accent stays.
 */
export function dominantColors(pixels: ArrayLike<number>, limit = 5): string[] {
  const buckets = new Map<
    number,
    { n: number; r: number; g: number; b: number }
  >();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const rgb: Rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const [, s, l] = rgbToHsl(rgb);
    if (s < 0.25 || l > 0.9 || l < 0.1) continue;
    const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4);
    const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bucket.n += 1;
    bucket.r += rgb[0];
    bucket.g += rgb[1];
    bucket.b += rgb[2];
    buckets.set(key, bucket);
  }
  const total = [...buckets.values()].reduce((sum, b) => sum + b.n, 0);
  const picked: Rgb[] = [];
  const ranked = [...buckets.values()].sort((a, b) => b.n - a.n);
  for (const bucket of ranked) {
    // A speck (under 1% of the coloured pixels) is anti-aliasing, not a colour of the logo.
    if (bucket.n < total * 0.01) break;
    const rgb: Rgb = [
      bucket.r / bucket.n,
      bucket.g / bucket.n,
      bucket.b / bucket.n,
    ];
    if (picked.some((other) => distance(other, rgb) < 70)) continue;
    picked.push(rgb);
    if (picked.length >= limit) break;
  }
  return picked.map(toHex);
}

function distance(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** A suggestion as the person is offered it: already dark enough for AA, so picking it never triggers the notice. */
export function suggestionColor(hex: string): string {
  return deriveBrandPalette(hex)?.light.primary ?? hex;
}

/** Whether a logo is wider than it is tall enough to carry the company's name by itself (a wordmark). */
export function isWideLogo(width: number, height: number): boolean {
  return height > 0 && width / height >= 2.2;
}
