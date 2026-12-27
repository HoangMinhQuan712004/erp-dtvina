/**
 * A saved draft of a sales return, opened again in the short form it was typed in (`fullEntry` off). The drawer of the
 * note or of the invoice keeps its head and tabs; its first tab is this form, and its saving goes through here, because the
 * form types positive quantities while the record keeps them the way a return is stored.
 */
import { useApiClient, useSubmission } from '@nocobase/app-client';
import {
  useCallback,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';
import { FRAME_FILL_FLUSH } from '#components/document-form/frame-fill';
import { cn } from '#lib/utils';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';
import { useFeatureOff } from '#lib/features';

import { invalidForm, type useFormProblems } from '../../catalogs/errors.js';

import { textOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { editedCells } from '../../purchasing/model.js';
import { SalesReturnForm } from './form.js';
import {
  draftOfRecord,
  onScreen,
  returnBody,
  typedRows,
  type ReturnSource,
  type ReturnType,
} from './model.js';

type FormProblems = globalThis.ReturnType<typeof useFormProblems>;

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

export interface ReturnDraftEdit {
  /** The record is a draft of a return and this project draws it in the short form. */
  readonly active: boolean;
  readonly dirty: boolean;
  readonly dirtyCount: number;
  /** The rows something is returned on. */
  readonly count: number | undefined;
  readonly save: () => Promise<void>;
  readonly discard: () => void;
  /** The server's refusals of the confirm step, put at their cells. */
  readonly showError: (page: RecordPageContextValue, error: unknown) => boolean;
  readonly tab: (
    page: RecordPageContextValue,
    send?: {
      readonly label: ReactNode;
      readonly onSelect: () => void;
      readonly disabled?: boolean;
    },
  ) => ReactElement;
}

export function useReturnDraft(
  type: ReturnType,
  id: string,
  record: Readonly<Record<string, unknown>> | undefined,
  problems: FormProblems,
): ReturnDraftEdit {
  const api = useApiClient();
  const submission = useSubmission();
  const shortEntry = useFeatureOff('fullEntry');
  const status = textOf(record?.status);
  const sourceId = textOf(record?.returnAgainst);
  const active =
    shortEntry &&
    record?.isReturn === true &&
    Boolean(sourceId) &&
    (status === 'draft' || status === 'returned');
  const source = useListData<{ data: ReturnSource }>(
    `sales/returns/source?${new URLSearchParams({ type, id: sourceId }).toString()}`,
    {
      active,
      keepPreviousData: true,
      scopes: [`documents/${type}`],
    },
  ).data?.data;
  const [edits, setEdits] = useState<Edits>();

  const changed = (base: CatalogDraft, draft: CatalogDraft): boolean =>
    source !== undefined &&
    JSON.stringify(returnBody(source, base)) !==
      JSON.stringify(returnBody(source, draft));
  const dirty =
    active && edits !== undefined && changed(edits.base, edits.draft);

  const save = useCallback(async () => {
    if (!source || !edits) return;
    const made = returnBody(source, edits.draft);
    // A change says "no" out loud: left out, an unticked box would keep its old answer.
    const body =
      source.type === 'salesInvoice'
        ? {
            ...made,
            values: {
              ...made.values,
              updateStock: made.values.updateStock === true,
            },
          }
        : made;
    const path = `documents/${type}/records/${encodeURIComponent(id)}`;
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: {
              ...body,
              ...(edits.base.mark ? { mark: edits.base.mark } : {}),
            },
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!saved) return;
    } catch (error) {
      settleSubmission(submission, error);
      const failed = onScreen(problems.server(error, edits.draft), edits.draft);
      throw Object.keys(failed).length ? invalidForm(failed, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${type}`] });
  }, [api, edits, id, problems, source, submission, type]);

  const stored =
    active && source && record ? draftOfRecord(source, record) : undefined;

  return {
    active,
    dirty,
    dirtyCount: edits ? editedCells(edits.base, edits.draft) : 0,
    count: edits ? typedRows(edits.draft).length : undefined,
    save,
    discard: () => setEdits(undefined),
    showError: (page, error) => {
      const draft = edits?.draft ?? stored;
      if (!draft) return false;
      const shown = onScreen(problems.server(error, draft), draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
    tab: (page, send) => {
      if (!source || !stored) return <Skeleton className='h-40 w-full' />;
      const stamp = textOf(page.bundle.record.updatedAt);
      const kept =
        edits && (edits.stamp === stamp || changed(edits.base, edits.draft))
          ? edits
          : undefined;
      const draft = kept?.draft ?? stored;
      return (
        // `document-frame` tells the record page that the tab is all form: no padding, the bar at the drawer's foot.
        <div
          data-slot='document-frame'
          className={cn('flex min-w-0 flex-col', FRAME_FILL_FLUSH)}
        >
          <SalesReturnForm
            source={source}
            draft={draft}
            onChange={
              page.editable
                ? (next) => {
                    setEdits({
                      stamp: kept?.stamp ?? stamp,
                      base: kept?.base ?? stored,
                      draft: next,
                    });
                    if (Object.keys(page.errors).length) page.replaceErrors({});
                  }
                : undefined
            }
            problems={page.errors}
            idPrefix='sales-return'
            bar={
              page.editable
                ? {
                    onSave: () => void page.save(),
                    busy: page.saving,
                    edited: editedCells(kept?.base ?? stored, draft),
                    pageSaves: true,
                    send,
                    onDiscard: () => {
                      setEdits(undefined);
                      page.replaceErrors({});
                    },
                  }
                : undefined
            }
          />
        </div>
      );
    },
  };
}
