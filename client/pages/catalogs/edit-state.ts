import type { DocumentTypeDescription } from '#components/document-list';

import type { CatalogConfig } from './config.js';
import {
  changesOf,
  movedProblems,
  problemsOf,
  type CatalogDraft,
} from './form-model.js';

/** A form being edited, and the version of the record it started from. */
export interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/**
 * The errors of the last save once the form changed: a field changed to something that passes the form's own check drops
 * its error, a line's error follows its line. `undefined` when nothing moved.
 */
export function errorsAfter(
  errors: Readonly<Record<string, string>>,
  description: DocumentTypeDescription,
  config: CatalogConfig,
  draft: CatalogDraft,
  next: CatalogDraft,
): Record<string, string> | undefined {
  const found = problemsOf(description, next, (field) => field.name, config);
  const moved = movedProblems(errors, draft, next);
  const still = Object.fromEntries(
    Object.entries(moved).filter(
      ([path]) =>
        found[path] ||
        !(path.startsWith('lines.')
          ? next.lines !== draft.lines
          : next.values[path] !== draft.values[path]),
    ),
  );
  return Object.keys(still).join() !== Object.keys(errors).join() ||
    Object.keys(moved).length !== Object.keys(errors).length
    ? still
    : undefined;
}

/** How many boxes and line tables an edit has changed since the record was read. */
export function changedCount(
  description: DocumentTypeDescription,
  edits: Edits | undefined,
): number {
  const body = edits && changesOf(description, edits.base, edits.draft);
  return body
    ? Object.keys(body.values ?? {}).length +
        Object.keys(body.lines ?? {}).length
    : 0;
}
