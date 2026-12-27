/**
 * What the drawers of a request for quotation and of a quotation share: the draft held beside the record page, its
 * save and confirm, and the command that makes documents.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import type { SubmitGate } from '#components/approval/submit-actions';
import type { DocumentTypeDescription } from '#components/document-list';
import { useRecordRead } from '#components/record-page/record-page';
import type { RecordPageContextValue } from '#components/record-page/context';
import { recordPath } from '#components/record-page/model';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';
import { useVisibleDescription } from '#lib/visible-type';

import { invalidForm, useFormProblems } from '../../catalogs/errors.js';
import {
  changesOf,
  draftOf,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { editedCells } from '../model.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

export function useDocumentEdits(typeKey: string, id: string) {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${typeKey}`,
  );
  const description = useVisibleDescription(typeKey, described.data?.data);
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  // One read with the page under it, so the record is known in the same render and nothing draws twice.
  const recordRead = useRecordRead(typeKey, id);
  const bundle = recordRead.data?.data;
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const seePage = useCallback((page: RecordPageContextValue) => {
    pageRef.current = page;
  }, []);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const path = recordPath(typeKey, id);
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!saved) return;
    } catch (error) {
      settleSubmission(submission, error);
      const failed = problems.server(error, edits.draft);
      throw Object.keys(failed).length ? invalidForm(failed, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${typeKey}`] });
  }, [api, description, edits, id, problems, submission, typeKey]);

  /** "Xác nhận": the draft is saved first; a refusal is shown at its cell. */
  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        if (dirty) {
          try {
            await save();
          } catch {
            toaster.show({
              type: 'error',
              title: t('purchasingScreens.saveFirstFailed'),
            });
            return;
          }
        }
        void go();
      })();
    },
    onError: (error) => {
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const draft = edits?.draft ?? draftOf(description, bundle.record);
      const shown = problems.server(error, draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  /** The draft on screen for the page's record: the typed one, else the stored one. */
  const draftFor = (page: RecordPageContextValue) => {
    const record = page.bundle.record;
    const stamp = textOf(record.updatedAt);
    const stored = draftOf(description!, record);
    const kept =
      edits &&
      (edits.stamp === stamp ||
        changesOf(description!, edits.base, edits.draft) !== undefined)
        ? edits
        : undefined;
    const draft = kept?.draft ?? stored;
    const edit = (next: CatalogDraft): void => {
      setEdits({
        stamp: kept?.stamp ?? stamp,
        base: kept?.base ?? stored,
        draft: next,
      });
      if (Object.keys(page.errors).length) page.replaceErrors({});
    };
    const bar = (editable: boolean) =>
      // The bar stands after the first change (or a refusal that has something to show).
      editable &&
      (kept ||
        (textOf(record.status) === 'draft' &&
          (editedCells(stored, draft) > 0 ||
            Object.keys(page.errors).length > 0)))
        ? {
            onSave: () => void page.save(),
            busy: page.saving,
            edited: editedCells(kept?.base ?? stored, draft),
            pageSaves: true,
            onDiscard: () => {
              setEdits(undefined);
              page.replaceErrors({});
            },
          }
        : undefined;
    return { draft, edit, bar };
  };

  return {
    description,
    bundle,
    seePage,
    draftFor,
    /** What `RecordPage` takes about the held draft. */
    page: {
      read: recordRead,
      submitGate: gate,
      dirtyCount:
        description && edits ? editedCells(edits.base, edits.draft) : 0,
      dirty,
      onSave: save,
      onDiscard: () => setEdits(undefined),
    },
  };
}

export interface MadeDocument {
  readonly id: string;
  readonly number: string | null;
}

/**
 * One command that makes drafts (quotation, orders): sent once by its operation key, then the draft is opened, or the
 * list with their numbers when there are several. A refusal is said in words.
 */
export function useMake(): {
  readonly working: boolean;
  readonly make: (
    path: string,
    body: Record<string, unknown>,
    to: string,
    scope: string,
  ) => Promise<void>;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const [working, setWorking] = useState(false);
  const make = async (
    path: string,
    body: Record<string, unknown>,
    to: string,
    scope: string,
  ): Promise<void> => {
    setWorking(true);
    try {
      const made = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: MadeDocument | MadeDocument[] }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!made) return;
      const all = Array.isArray(made) ? made : [made];
      announceDataChange({ scopes: [`documents/${scope}`] });
      toaster.show({
        type: 'success',
        title: t('purchasingScreens.created', {
          number: all.map((one) => one.number ?? '').join(', '),
        }),
      });
      await navigate(
        all.length === 1 ? `${to}/${encodeURIComponent(all[0].id)}` : to,
      );
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, {
          ...found?.metadata,
          defaultValue: t('purchasingScreens.createFailed'),
        }),
      });
    } finally {
      setWorking(false);
    }
  };
  return { working, make };
}
