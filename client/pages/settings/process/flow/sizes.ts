/** The size of the diagram's parts in pixels (docs/design/luong-duyet-dag.md, 5.2; mock-v2: a step card 264 wide). */
export const SIZES = {
  node: 264,
  step: 76,
  fork: 54,
  gap: 30,
  forkGap: 64,
  label: 24,
} as const;

/** The text width inside a card: 264 less the padding (12 + 12), the icon (16) and its gap (8) on the title line. */
const TITLE_WIDTH = SIZES.node - 24 - 24;
const LINE_WIDTH = SIZES.node - 24;

let canvas: CanvasRenderingContext2D | null | undefined;
let family = '';
const widths = new Map<string, number>();

/** The width of a text in a font, measured once: the family is read once and every answer is kept, so a redraw asks nothing of the browser. */
function widthOf(text: string, font: string): number {
  const key = `${font}|${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  if (canvas === undefined) {
    canvas =
      typeof document === 'undefined'
        ? null
        : document.createElement('canvas').getContext('2d');
    family =
      typeof document === 'undefined'
        ? 'sans-serif'
        : getComputedStyle(document.body).fontFamily || 'sans-serif';
    // Widths measured before the page's own font arrived are of the wrong font.
    if (typeof document !== 'undefined')
      void document.fonts?.ready.then(() => widths.clear());
  }
  if (!canvas) return text.length * 7.4;
  canvas.font = `${font} ${family}`;
  const width = canvas.measureText(text).width;
  if (widths.size > 5000) widths.clear();
  widths.set(key, width);
  return width;
}

/** How many lines a text takes in `width` pixels: words wrap, nothing is cut with "…" (the card grows instead). */
export function linesOf(text: string, font: string, width: number): number {
  if (!text) return 0;
  let lines = 1;
  let line = '';
  for (const word of text.split(/\s+/u)) {
    const next = line ? `${line} ${word}` : word;
    if (line && widthOf(next, font) > width) {
      lines += 1;
      line = word;
    } else line = next;
  }
  return lines;
}

/** The height of a step card: the title (14px, bold), who approves (12px) and where a rejection goes (12px). */
export function stepHeight(words: {
  readonly title: string;
  readonly who: string;
  readonly reject: string;
}): number {
  const title = Math.max(1, linesOf(words.title, '600 14px', TITLE_WIDTH));
  const who = Math.max(1, linesOf(words.who, '400 12px', LINE_WIDTH));
  const reject = linesOf(words.reject, '400 12px', LINE_WIDTH);
  return Math.max(SIZES.step, 16 + title * 20 + who * 16 + reject * 16 + 4);
}

/** The height of a Điều kiện or Song song card. */
export function forkHeight(words: {
  readonly title: string;
  readonly sub: string;
}): number {
  const title = Math.max(1, linesOf(words.title, '600 14px', TITLE_WIDTH));
  const sub = Math.max(1, linesOf(words.sub, '400 12px', LINE_WIDTH));
  return Math.max(SIZES.fork, 16 + title * 20 + sub * 16 + 2);
}
