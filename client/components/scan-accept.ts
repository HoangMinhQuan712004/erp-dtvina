import { gs1CheckDigit } from '../../server/catalogs/barcode-types.js';

/**
 * Which read of the camera is taken. Pure, so a test can run it.
 *
 * A code whose symbology carries a check (EAN, UPC, Code 128, QR) is taken at its first read. Code 39 and ITF carry none, so a
 * smudge or half a label can give another, shorter code: they are taken only when the next read says the same (owner, 2026-12-26:
 * "quét kém chính xác").
 */
export type ScanFormat =
  'EAN13' | 'EAN8' | 'UPCA' | 'UPCE' | 'Code128' | 'Code39' | 'ITF' | 'QRCode';

/** The only symbologies the software can use: what an item, batch, serial or warehouse code can be printed as (and supplier QR). */
export const SCAN_FORMATS: readonly ScanFormat[] = [
  'EAN13',
  'EAN8',
  'UPCA',
  'UPCE',
  'Code128',
  'Code39',
  'ITF',
  'QRCode',
];

export interface ScanHit {
  readonly value: string;
  readonly format: ScanFormat;
}

/**
 * A UPC code is one code with two spellings: the 12 digits printed under the bars, or the same with a leading 0 as an EAN-13. The
 * zxing reader gives the 13, Android's gives the 12: the camera hands over the printed 12 on every phone.
 */
export function plainCode(hit: ScanHit): string {
  const upc = hit.format !== 'Code128' && hit.format !== 'Code39';
  return upc && hit.format !== 'QRCode' && /^0\d{12}$/u.test(hit.value)
    ? hit.value.slice(1)
    : hit.value;
}

const checkDigitRight = (value: string): boolean =>
  /^\d+$/u.test(value) && value.endsWith(gs1CheckDigit(value.slice(0, -1)));

/** How long a first read of an unchecked code waits for its second. */
const CONFIRM_MS = 1500;

/** Takes the reads of one camera run; gives back the code once it is sure. */
export function confirmReads(): (
  hit: ScanHit,
  now: number,
) => string | undefined {
  let first: { code: string; at: number } | undefined;
  return (hit, now) => {
    const code = plainCode(hit);
    // EAN and UPC-A are checked again here; UPC-E's own digit is not the last one of what the readers give.
    if (
      hit.format === 'EAN13' ||
      hit.format === 'EAN8' ||
      hit.format === 'UPCA'
    )
      return checkDigitRight(hit.value) ? code : undefined;
    if (hit.format !== 'Code39' && hit.format !== 'ITF') return code;
    const sure = first?.code === code && now - first.at <= CONFIRM_MS;
    first = { code, at: now };
    return sure ? code : undefined;
  };
}

/** A code still in sight is not given again until it has been away this long. */
const AGAIN_MS = 2500;
/** Out of sight this long, with another code read in between, means the person moved on and came back. */
const SWAPPED_MS = 800;

/**
 * For a camera that stays open: whether this sighting is a new scan. A box held under the camera gives its code once; taken away
 * and shown again it gives it again (one more on the line). Two labels in sight together do not take turns adding themselves.
 */
export function repeatGate(): (code: string, now: number) => boolean {
  const seen = new Map<string, number>();
  let given = '';
  return (code, now) => {
    const last = seen.get(code);
    seen.set(code, now);
    const fresh =
      last === undefined ||
      now - last > AGAIN_MS ||
      (given !== code && now - last > SWAPPED_MS);
    if (fresh) given = code;
    return fresh;
  };
}

/** A read's place in the picture that was read, as fractions of its height from the top. */
export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/**
 * Only a code that reaches into the middle half of the aim frame is taken: a neighbouring label whose edge shows at the top or
 * bottom of the frame is not the one being aimed at.
 */
export const inMiddle = (span: Span): boolean =>
  span.top <= 0.75 && span.bottom >= 0.25;

/** Of several reads of one picture, the one nearest the middle. */
export function nearestMiddle<T extends { readonly span: Span }>(
  hits: readonly T[],
): T | undefined {
  const off = (hit: T): number =>
    Math.abs((hit.span.top + hit.span.bottom) / 2 - 0.5);
  return hits
    .filter((hit) => inMiddle(hit.span))
    .sort((a, b) => off(a) - off(b))[0];
}
