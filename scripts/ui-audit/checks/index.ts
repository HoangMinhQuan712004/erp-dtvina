import type { CheckContext, Finding, H } from './helpers.ts';
import { icons, keepList } from './tables.ts';
import {
  cellOverflow,
  cellPadding,
  inputHeights,
  nameColumn,
  rowSizes,
  touchTargets,
} from './layout.ts';
import {
  editRows,
  filesAndComments,
  folds,
  headAndDuplicates,
  printedTwice,
  requiredInFold,
} from './structure.ts';
import { bandHeight } from './band.ts';
import { blankTabBody, chipInBody, isoDateTime, leftMargin } from './review.ts';
import { narrowHead, tabStrip } from './strip.ts';
import {
  emptyColumn,
  emptyTable,
  inputSurface,
  names,
  readViewInputs,
  cardFacts,
  rowAlign,
  verticalCut,
} from './space.ts';
import { bodyFont, controlHeights, drawerPadding } from './density.ts';
import {
  numberColour,
  numberText,
  paneOverflow,
  placeholderCut,
  switchGap,
} from './repeat.ts';
import { shortLayout, shortTable } from './short.ts';
import { clip, colours, fontSizes, rightAlignedParagraph } from './text.ts';

export type Check = {
  id: string;
  /** Rules this check measures, for the report's "Luật đã áp" table. */
  rules: string[];
  run: (h: H, ctx: CheckContext) => Finding[];
};

/**
 * Every check that runs inside the page. To add one: write a function `(h, ctx) => Finding[]` in a file here, list it below.
 * It is serialised with `Function.prototype.toString`, so it may use only `h`, `ctx` and the page's globals, never an import.
 * The two checks that need the mouse (two columns scroll apart) and the console (page errors) live in ../scroll.ts and ../run.mjs.
 */
export const CHECKS: Check[] = [
  { id: 'clip', rules: ['22'], run: clip },
  { id: 'cellOverflow', rules: ['table'], run: cellOverflow },
  { id: 'cellPadding', rules: ['table', '22'], run: cellPadding },
  { id: 'nameColumn', rules: ['table'], run: nameColumn },
  { id: 'inputHeights', rules: ['23'], run: inputHeights },
  { id: 'rowSizes', rules: ['22'], run: rowSizes },
  { id: 'folds', rules: ['24'], run: folds },
  { id: 'requiredInFold', rules: ['24'], run: requiredInFold },
  { id: 'filesAndComments', rules: ['25', '5'], run: filesAndComments },
  { id: 'printedTwice', rules: ['17'], run: printedTwice },
  {
    id: 'headAndDuplicates',
    rules: ['1', '10', '17', '18'],
    run: headAndDuplicates,
  },
  { id: 'editRows', rules: ['22', '23'], run: editRows },
  { id: 'keepList', rules: ['10b'], run: keepList },
  { id: 'icons', rules: ['26'], run: icons },
  { id: 'fontSizes', rules: ['20'], run: fontSizes },
  { id: 'colours', rules: ['21'], run: colours },
  { id: 'rightAlignedParagraph', rules: ['16'], run: rightAlignedParagraph },
  { id: 'touchTargets', rules: ['touch'], run: touchTargets },
  { id: 'emptyColumn', rules: ['27'], run: emptyColumn },
  { id: 'readViewInputs', rules: ['28'], run: readViewInputs },
  { id: 'verticalCut', rules: ['29'], run: verticalCut },
  { id: 'rowAlign', rules: ['30'], run: rowAlign },
  { id: 'cardFacts', rules: ['card'], run: cardFacts },
  { id: 'placeholderCut', rules: ['22'], run: placeholderCut },
  { id: 'paneOverflow', rules: ['34'], run: paneOverflow },
  { id: 'numberColour', rules: ['3'], run: numberColour },
  { id: 'numberText', rules: ['22b'], run: numberText },
  { id: 'switchGap', rules: ['24'], run: switchGap },
  { id: 'emptyTable', rules: ['31'], run: emptyTable },
  { id: 'inputSurface', rules: ['32'], run: inputSurface },
  { id: 'tabStrip', rules: ['35'], run: tabStrip },
  { id: 'narrowHead', rules: ['36'], run: narrowHead },
  { id: 'names', rules: ['33'], run: names },
  { id: 'bandHeight', rules: ['37'], run: bandHeight },
  { id: 'isoDateTime', rules: ['33'], run: isoDateTime },
  { id: 'blankTabBody', rules: ['31'], run: blankTabBody },
  { id: 'chipInBody', rules: ['1', '17'], run: chipInBody },
  { id: 'leftMargin', rules: ['16'], run: leftMargin },
  { id: 'controlHeights', rules: ['density'], run: controlHeights },
  { id: 'drawerPadding', rules: ['density'], run: drawerPadding },
  { id: 'bodyFont', rules: ['density'], run: bodyFont },
  { id: 'shortLayout', rules: ['short'], run: shortLayout },
  { id: 'shortTable', rules: ['short'], run: shortTable },
];
