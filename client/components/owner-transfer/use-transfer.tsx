import {
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useState, type ReactNode } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import { showTransferDone } from './done-store.js';
import { documentParts, type TransferResult } from './model.js';

/** How long "Hoàn tác" stays on the notice. */
const UNDO_MS = 10_000;

type TFunction = ReturnType<typeof useTranslation>['t'];

/** The reasons the server refuses a record with, in plain words; any other reads "could not be changed". */
const REASONS: readonly string[] = [
  'ACTION_DENIED',
  'DOC_NOT_FOUND',
  'OWNER_LOCKED',
  'CONFLICT',
  'OWNER_CANNOT_VIEW',
  'OWNER_NOT_RESTORABLE',
];

/** "2 báo giá và 1 đơn bán". */
export function documentsText(
  t: TFunction,
  counts: Readonly<Record<string, number>>,
): string {
  return documentParts(counts)
    .map((part) =>
      t(`ownerTransfer.docs.${part.type}`, { count: part.count }),
    )
    .join(t('ownerTransfer.and'));
}

function reasonsText(t: TFunction, rejected: readonly { reason: string }[]): string {
  return [
    ...new Set(
      rejected.map((item) =>
        t(
          `ownerTransfer.reasons.${REASONS.includes(item.reason) ? item.reason : 'other'}`,
        ),
      ),
    ),
  ].join(', ');
}

/** `text` with the name set in bold: the sentence's translation carries the place of `{{owner}}`. */
function withBold(text: string, mark: string, name: string): ReactNode {
  const [before = '', after = ''] = text.split(mark);
  return (
    <>
      {before}
      <b className='font-semibold'>{name}</b>
      {after}
    </>
  );
}

export interface TransferInput {
  readonly ids: readonly string[];
  /** What the notice calls the records: the name of the only one, or "3 khách hàng". */
  readonly label: string;
  readonly owner: { readonly id: string; readonly name: string };
  readonly withDocuments: boolean;
  /** The words for a record that was refused ("khách hàng"). */
  readonly noun: string;
}

/**
 * Runs a transfer under one operation key, tells the person what happened in words (what moved, what was refused and why)
 * and offers "Hoàn tác" for about ten seconds: the undo is one call that hands each record back to the owner it had.
 */
export function useOwnerTransfer(type: string): {
  readonly run: (input: TransferInput) => Promise<TransferResult | undefined>;
  readonly busy: boolean;
  readonly problem: string | undefined;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  // The undo is its own operation, under a key of its own.
  const restoring = useSubmission();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const path = `documents/${type}/owner`;

  const announce = useCallback(
    (linked: readonly string[]) =>
      announceDataChange({
        scopes: [type, ...linked].map((key) => `documents/${key}` as const),
      }),
    [type],
  );

  const undo = useCallback(
    async (result: TransferResult) => {
      try {
        const data = await restoring.run(
          {
            path: `documents/${type}/ownerRestore`,
            moves: result.moves,
            notice: result.notice,
          },
          (key, signal) =>
            api
              .request<{
                data: {
                  restored: number;
                  unchanged: number;
                  rejected: { type: string; id: string; reason: string }[];
                };
              }>({
                path: `documents/${type}/ownerRestore`,
                method: 'PUT',
                json: { moves: result.moves, notice: result.notice },
                headers: { 'Idempotency-Key': key },
                signal,
              })
              .then((body) => body.data),
        );
        if (!data) return;
        announce(result.linked.map((item) => item.type));
        toaster.show({
          type: data.rejected.length ? 'warning' : 'success',
          title: data.rejected.length
            ? t('ownerTransfer.undonePartly', {
                count: data.rejected.length,
                reasons: reasonsText(t, data.rejected),
              })
            : t('ownerTransfer.undone'),
        });
      } catch {
        toaster.show({ type: 'error', title: t('ownerTransfer.undoFailed') });
      }
    },
    [api, announce, restoring, t, toaster, type],
  );

  const run = useCallback(
    async (input: TransferInput): Promise<TransferResult | undefined> => {
      setBusy(true);
      setProblem(undefined);
      const body = {
        ids: input.ids,
        ownerId: input.owner.id,
        ...(input.withDocuments ? { withDocuments: true } : {}),
      };
      try {
        const result = await submission.run(
          { path, ...body },
          (key, signal) =>
            api
              .request<{ data: TransferResult }>({
                path,
                method: 'PUT',
                json: body,
                headers: { 'Idempotency-Key': key },
                signal,
              })
              .then(({ data }) => data),
        );
        if (!result) return undefined;
        announce(result.linked.map((item) => item.type));
        const docs: Record<string, number> = {};
        for (const item of result.linked)
          if (item.changed) docs[item.type] = item.changed;
        const mark = '\u0001';
        const lines: string[] = [];
        if (result.rejected.length)
          lines.push(
            t('ownerTransfer.refused', {
              count: result.rejected.length,
              noun: input.noun,
              reasons: reasonsText(t, result.rejected),
            }),
          );
        for (const item of result.linked) {
          const name = t(`ownerTransfer.docName.${item.type}`);
          if (item.skipped)
            lines.push(
              t(`ownerTransfer.skipped.${item.skipped}`, {
                type: name,
                name: input.owner.name,
              }),
            );
          else if (item.rejected.length)
            lines.push(
              t('ownerTransfer.refused', {
                count: item.rejected.length,
                noun: name,
                reasons: reasonsText(t, item.rejected),
              }),
            );
        }
        const nothing = result.changed === 0 && !Object.keys(docs).length;
        const what = Object.keys(docs).length
          ? t('ownerTransfer.withDocs', {
              records: input.label,
              docs: documentsText(t, docs),
            })
          : input.label;
        const sentence = withBold(
          t('ownerTransfer.done', { what, owner: mark }),
          mark,
          input.owner.name,
        );
        if (!lines.length && !nothing) {
          showTransferDone({
            text: sentence,
            undo: result.moves.length ? () => void undo(result) : undefined,
          });
          return result;
        }
        toaster.show({
          type: lines.length ? 'warning' : 'info',
          title: nothing
            ? t('ownerTransfer.nothing', { name: input.owner.name })
            : sentence,
          ...(lines.length
            ? { description: lines.join(' ') }
            : {}),
          duration: UNDO_MS,
          ...(result.moves.length
            ? {
                action: {
                  label: t('ownerTransfer.undo'),
                  onClick: () => void undo(result),
                },
              }
            : {}),
        });
        return result;
      } catch (error) {
        settleSubmission(submission, error);
        const reason = (error as { reason?: string } | null)?.reason;
        setProblem(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : reason
              ? t(`docs.errors.${reason}`, { ...refusalData(error),
                  defaultValue: t('ownerTransfer.failed'),
                })
              : t('ownerTransfer.failed'),
        );
        // The outcome may be unknown: read the list again.
        announce([]);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [announce, api, path, submission, t, toaster, undo],
  );

  return { run, busy, problem };
}
