import { formatAmount } from '../../catalogs/form-model.js';

/**
 * `other_charges_calculation` is the server's plain list of what each tax took from each item row, one line per pair
 * ("1/1: 37470000 x 10 = 3747000", ERPNext `set_other_charges_calculation`). The view does not print that string: each line is
 * a sentence, with the figures written the way the rest of the application writes them.
 */
export interface ChargeLine {
  readonly item: string;
  readonly tax: string;
  readonly taxable: string;
  readonly rate: string;
  readonly amount: string;
}

const LINE =
  /^\s*(\d+)\s*\/\s*(\d+)\s*:\s*(-?[\d.]+)\s*[x×]\s*(-?[\d.]+)\s*=\s*(-?[\d.]+)\s*$/u;

/** The lines of the text that have the shape; a line that does not is left out rather than shown raw. */
export function chargeLines(
  text: string,
  language: string,
): readonly ChargeLine[] {
  return text.split('\n').flatMap((line) => {
    const match = LINE.exec(line);
    if (!match) return [];
    return [
      {
        item: match[1],
        tax: match[2],
        taxable: formatAmount(match[3], language),
        rate: formatAmount(match[4], language),
        amount: formatAmount(match[5], language),
      },
    ];
  });
}
