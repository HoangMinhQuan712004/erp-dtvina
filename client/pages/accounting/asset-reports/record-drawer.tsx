import { createElement, type ReactElement } from 'react';

import { DocRecordScreen } from '../doc-screen/record-screen.js';
import { ASSET_SCREEN } from '../assets/screens.js';

/** A card's drawer over an asset report: the card's own record screen, so what the person may do there is the card's business. */
export function AssetRecordPage(): ReactElement {
  return createElement(DocRecordScreen, { config: ASSET_SCREEN });
}
