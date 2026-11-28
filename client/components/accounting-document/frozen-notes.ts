import { createElement, type ReactNode } from 'react';

import { FrozenDateNote } from './frozen-date.js';
import { isFrozenDay, type AccountingControls } from './frozen-controls.js';

/**
 * The note under the posting date field of an accounting form (the `notes` of `CatalogFields`): present only when the date falls
 * in a closed period, so a form that is not affected draws nothing under the field.
 */
export function frozenNotes(
  posting: string | undefined,
  controls: AccountingControls,
): Readonly<Record<string, ReactNode>> | undefined {
  return isFrozenDay(posting, controls.frozenTillDate)
    ? { postingDate: createElement(FrozenDateNote, { posting, controls }) }
    : undefined;
}
