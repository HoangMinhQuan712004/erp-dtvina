import { ApiClientError } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { fieldErrorsOf } from '#components/record-page/model';

import { capitalized, useCatalogNoun } from './noun.js';
import {
  formFields,
  onScreenPath,
  type CatalogDraft,
  type FormProblems,
} from './form-model.js';

function fieldAt(
  description: DocumentTypeDescription,
  path: string,
): DescribedField | undefined {
  const line = /^lines\.([^.]+)\.\d+\.(.+)$/u.exec(path);
  if (!line) return formFields(description).find((item) => item.name === path);
  return description.lines
    .find((item) => item.key === line[1])
    ?.fields.find((item) => item.name === line[2]);
}

/** The header fields the form on screen marks with "*" (short frame and document frame). */
function markedRequired(): readonly string[] {
  return Array.from(
    document.querySelectorAll(
      '[data-doc-field]:has([data-short-star], [data-slot="doc-required"])',
    ),
    (element) => element.getAttribute('data-doc-field') ?? '',
  );
}

function valueAt(draft: CatalogDraft, path: string): string {
  const line = /^lines\.([^.]+)\.(\d+)\.(.+)$/u.exec(path);
  const value = line
    ? draft.lines[line[1]]?.[Number(line[2])]?.values[line[3]]
    : draft.values[path];
  return String(value ?? '').trim();
}

/** What an empty box asks for: "Chọn …" where a person picks, "Nhập …" where they type. */
const askKey = (field: DescribedField | undefined): string =>
  field?.catalog || field?.type === 'choice'
    ? 'catalogs.errors.choose'
    : 'catalogs.errors.required';

/**
 * Problems as sentences: those found before asking the server, and the server's field violations, whose own words are
 * for developers and are replaced by the form's.
 */
export function useFormProblems(
  description: DocumentTypeDescription | undefined,
) {
  const { t } = useTranslation();
  const noun = useCatalogNoun();
  const local = useCallback(
    (problems: FormProblems): Record<string, string> =>
      Object.fromEntries(
        Object.entries(problems).map(([path, problem]) => [
          path,
          t(problem.key, problem.values as Record<string, unknown>),
        ]),
      ),
    [t],
  );
  const server = useCallback(
    (error: unknown, draft: CatalogDraft): Record<string, string> => {
      const reason = (error as { reason?: string } | null)?.reason;
      // What a refusal names (the item, the unit), for its sentence.
      const metadata = (
        error as {
          payload?: { error?: { metadata?: Record<string, unknown> } };
        } | null
      )?.payload?.error?.metadata;
      const refused = Object.fromEntries(
        Object.entries(fieldErrorsOf(error)).map(([sent, words]) => {
          const path = onScreenPath(sent, draft);
          const field = description ? fieldAt(description, path) : undefined;
          const label = field ? t(field.title) : path;
          const target = field?.catalog ? noun(field.catalog) : label;
          const key = /iscountPercentage$/u.test(path)
            ? 'catalogs.errors.discountRange'
            : /(?:^|\.)discountAmount$/u.test(path)
              ? 'catalogs.errors.discountAmountRange'
              : reason === 'REF_INACTIVE'
                ? 'catalogs.errors.inactive'
                : reason === 'REF_NOT_FOUND'
                  ? 'catalogs.errors.notFound'
                  : reason === 'DUPLICATE_LINE'
                    ? 'catalogs.errors.duplicateLine'
                    : reason === 'NAME_TAKEN' ||
                        reason?.startsWith('TREE_') ||
                        reason?.startsWith('ACCOUNTING_') ||
                        reason?.startsWith('PURCHASING_') ||
                        reason?.startsWith('DOCUMENT_PRICE_') ||
                        reason?.startsWith('ITEM_')
                      ? `docs.errors.${reason}`
                      : // An empty box is not a wrong value: it asks for one.
                        !valueAt(draft, path) && field
                        ? askKey(field)
                        : /required/u.test(words)
                          ? askKey(field)
                          : 'catalogs.errors.invalid';
          return [
            path,
            t(key, {
              ...metadata,
              noun: target,
              Noun: capitalized(target),
              field: label.toLocaleLowerCase(),
            }),
          ];
        }),
      );
      // The server stops at what it reads first: every other box marked "*" and still empty is said in the same pass.
      if (!description || !Object.keys(refused).length) return refused;
      for (const name of markedRequired()) {
        const field = fieldAt(description, name);
        if (!field || refused[name] || valueAt(draft, name)) continue;
        refused[name] = t(askKey(field), {
          field: t(field.title).toLocaleLowerCase(),
        });
      }
      return refused;
    },
    [description, t, noun],
  );
  return { local, server };
}

/** A rejection the record page reads like the server's own: its tabs are marked and the fields show the sentences. */
export function invalidForm(
  problems: Readonly<Record<string, string>>,
  cause?: unknown,
): ApiClientError {
  const failed = cause instanceof ApiClientError ? cause : undefined;
  return new ApiClientError('The form is not valid.', {
    status: failed?.status ?? 400,
    reason: failed?.reason,
    method: 'PATCH',
    url: '',
    payload: {
      error: {
        fieldViolations: Object.entries(problems).map(
          ([field, description]) => ({ field, description }),
        ),
      },
    },
  });
}

/** Moves to the first field marked invalid, once it is on screen. */
export function focusFirstInvalid(root: HTMLElement | null): void {
  if (!root) return;
  requestAnimationFrame(() => {
    const field = root.querySelector<HTMLElement>(
      '[aria-invalid="true"], [data-slot="choice-field"][data-invalid] button',
    );
    field?.focus();
    field?.scrollIntoView?.({ block: 'nearest' });
  });
}
