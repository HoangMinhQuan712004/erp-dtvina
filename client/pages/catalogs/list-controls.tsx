import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { MessageSquare, UserRoundPen } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { StatusBadge } from '#components/status-badge';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { UserPicker } from '../settings/organization/user-picker.js';
import type { OrgPerson } from '../settings/organization/model.js';
import type { CatalogKey } from './config.js';
import { STATE_TONES, stateOf } from './list-model.js';
import { useCatalogNoun } from './noun.js';

/** "Trạng thái": a chip in the state's tone; a new state is one more entry of `STATE_TONES`. */
export function StateChip({
  record,
  size,
}: {
  readonly record: Readonly<Record<string, unknown>>;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  const state = stateOf(record);
  return (
    <StatusBadge tone={STATE_TONES[state]} size={size}>
      {t(`catalogs.state.${state}`)}
    </StatusBadge>
  );
}

/** The comments of a record: an icon and the number, drawn only when there are some. */
export function CommentCount({
  count,
}: {
  readonly count: number | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!count) return null;
  return (
    <span
      data-slot='comment-count'
      className='inline-flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums'
      title={t('catalogs.comments', { count })}
    >
      <MessageSquare aria-hidden className='size-3.5' />
      <span aria-hidden>{count}</span>
      <span className='sr-only'>{t('catalogs.comments', { count })}</span>
    </span>
  );
}

/** What `PUT /api/documents/:type/owner` answers. */
interface OwnerChanges {
  readonly changed: number;
  readonly unchanged: number;
  readonly rejected: readonly {
    readonly id: string;
    readonly reason: string;
  }[];
}

/** The refusals the dialog words; any other reason reads "could not be changed". */
const REFUSALS: readonly string[] = [
  'ACTION_DENIED',
  'DOC_NOT_FOUND',
  'OWNER_LOCKED',
];

/** How many refused records the result names before "and N more". */
const NAMED_REFUSALS = 5;

/**
 * "Đổi người phụ trách" of the rows picked on a list (docs/design/catalogs.md, "Đợt 2"): choose the person among those
 * who would still open the records, confirm, and read what was done and what was refused.
 */
export function OwnerChangeDialog({
  type,
  rows,
  onClose,
}: {
  readonly type: CatalogKey;
  /** The picked records; undefined while the dialog is closed. */
  readonly rows:
    readonly { readonly id: string; readonly code: string }[] | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const noun = useCatalogNoun()(type);
  const [picked, setPicked] = useState<OrgPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [outcome, setOutcome] = useState<
    { result: OwnerChanges; name: string } | undefined
  >();
  const open = rows !== undefined;
  const count = rows?.length ?? 0;
  const next = picked[0];
  const path = `documents/${type}/owner`;

  function close(): void {
    if (busy) return;
    setPicked([]);
    setProblem(undefined);
    setOutcome(undefined);
    onClose();
  }

  async function save(): Promise<void> {
    if (!next || !rows) return;
    const ids = rows.map((row) => row.id);
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await submission.run(
        { path, ids, ownerId: next.id },
        (key, signal) =>
          api
            .request<{ data: OwnerChanges }>({
              path,
              method: 'PUT',
              json: { ids, ownerId: next.id },
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data),
      );
      if (!result) return;
      announceDataChange({ scopes: [`documents/${type}`] });
      if (result.rejected.length) {
        setOutcome({ result, name: next.name });
        return;
      }
      toaster.show({
        type: 'success',
        title: t('catalogs.owner.done', {
          count: result.changed + result.unchanged,
          noun,
          name: next.name,
        }),
      });
      setPicked([]);
      onClose();
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      setProblem(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : reason
            ? t(`docs.errors.${reason}`, {
                defaultValue: t('catalogs.owner.failed'),
              })
            : t('catalogs.owner.failed'),
      );
      // The outcome may be unknown: read the list again.
      announceDataChange({ scopes: [`documents/${type}`] });
    } finally {
      setBusy(false);
    }
  }

  const codeOf = new Map((rows ?? []).map((row) => [row.id, row.code]));
  const refused = outcome?.result.rejected ?? [];
  return (
    <FormDialog
      open={open}
      onClose={close}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={UserRoundPen} tone='slate' />}
          title={t('catalogs.owner.title')}
        />
      }
      footer={
        outcome ? (
          <OverlayFooter
            hideCancel
            cleanText={t('catalogs.owner.partialNote')}
            primary={{
              label: t('catalogs.owner.finish'),
              onClick: close,
            }}
          />
        ) : (
          <OverlayFooter
            cleanText={t('catalogs.owner.summary', { count, noun })}
            primary={{
              label: t('catalogs.owner.confirm', { count, noun }),
              busy,
              disabled: !next,
              onClick: () => void save(),
            }}
          />
        )
      }
    >
      {outcome ? (
        <div className='flex flex-col gap-2 text-sm' data-slot='owner-outcome'>
          <p>
            {t('catalogs.owner.done', {
              count: outcome.result.changed + outcome.result.unchanged,
              noun,
              name: outcome.name,
            })}
          </p>
          <p className='text-muted-foreground'>
            {t('catalogs.owner.refused', { count: refused.length, noun })}
          </p>
          <ul className='flex flex-col gap-1'>
            {refused.slice(0, NAMED_REFUSALS).map((item) => (
              <li key={item.id} className='min-w-0 break-words'>
                <span className='font-medium tabular-nums'>
                  {codeOf.get(item.id) ?? item.id}
                </span>
                {': '}
                {t(
                  `catalogs.owner.reasons.${
                    REFUSALS.includes(item.reason) ? item.reason : 'other'
                  }`,
                )}
              </li>
            ))}
          </ul>
          {refused.length > NAMED_REFUSALS ? (
            <p className='text-muted-foreground'>
              {t('catalogs.owner.more', {
                count: refused.length - NAMED_REFUSALS,
              })}
            </p>
          ) : null}
        </div>
      ) : (
        <FormSection>
          <UserPicker
            label={t('catalogs.owner.picker')}
            value={picked}
            onChange={(people) => setPicked(people.slice(-1))}
            source={`documents/${type}/ownerOptions`}
            hiddenNote={t('catalogs.owner.pickerHidden', { noun })}
          />
          {problem ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem}
            </p>
          ) : null}
        </FormSection>
      )}
    </FormDialog>
  );
}
