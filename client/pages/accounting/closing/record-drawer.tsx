import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import { LedgerTab } from '#components/accounting-document/ledger-tab';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { DocumentTypeDescription } from '#components/document-list';
import { recordPath, withoutRecordTab } from '#components/record-page/model';
import type { RecordPageContextValue } from '#components/record-page/context';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { StatusBadge } from '#components/status-badge';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  changesOf,
  draftOf,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { invalidForm, useFormProblems } from '../../catalogs/errors.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { CLOSING_ICON, CLOSING_KEY, CLOSING_PATH } from './config.js';
import { ClosingFields } from './fields.js';
import { ClosingProgressPanel } from './progress.js';
import type { ClosingState } from './progress-model.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

const countEdited = (base: CatalogDraft, draft: CatalogDraft): number =>
  Object.keys(draft.values).filter(
    (name) => (draft.values[name] ?? '') !== (base.values[name] ?? ''),
  ).length;

/** The state of the closing job as a badge: running, done, failed (`gle_processing_status`). */
function JobBadge({
  status,
  state,
}: {
  readonly status: string;
  /** What the days of the job say; when known it leads, so the head and the progress never disagree. */
  readonly state: ClosingState | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!status) return null;
  const word =
    state === 'paused' || state === 'canceled' || state === 'queued'
      ? state
      : state === 'running'
        ? 'inProgress'
        : (state ?? status);
  const tone =
    word === 'completed'
      ? 'success'
      : word === 'failed'
        ? 'danger'
        : word === 'paused'
          ? 'warning'
          : word === 'canceled'
            ? 'neutral'
            : 'info';
  return (
    <StatusBadge tone={tone} size='sm' data-slot='closing-job-badge'>
      {word === 'paused' || word === 'canceled' || word === 'queued'
        ? t(
            `accountingClosing.progress.${word === 'queued' ? 'waiting' : word}`,
          )
        : t(
            `accounting.periodClosingVoucher.options.gleProcessingStatus.${word}`,
          )}
    </StatusBadge>
  );
}

function InfoTab({
  page,
  description,
  edits,
  onEdit,
  canChange,
  onState,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly canChange: boolean;
  readonly onState: (state: ClosingState) => void;
}): ReactElement {
  if (!description) return <Skeleton className='h-40 w-full' />;
  const record = page.bundle.record;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft) =>
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
  const approved = record.status === 'approved';
  const job = textOf(record.gleProcessingStatus);
  return (
    <div data-slot='closing-info-tab'>
      <ClosingFields
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='closing'
        top={
          approved && job ? (
            <ClosingProgressPanel
              id={String(record.id)}
              voucherStatus={job}
              errorMessage={textOf(record.errorMessage)}
              canChange={canChange}
              onChanged={page.reload}
              onState={onState}
            />
          ) : undefined
        }
        bar={
          page.editable
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: countEdited(kept?.base ?? stored, draft),
                pageSaves: true,
                onDiscard: () => {
                  onEdit(undefined);
                  page.replaceErrors({});
                },
              }
            : undefined
        }
      />
    </div>
  );
}

function ClosingRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${CLOSING_KEY}`,
  );
  const description = described.data?.data;
  const links = useCatalogLinks('accounting');
  const listPath = links.listPath(CLOSING_KEY) ?? `/accounting${CLOSING_PATH}`;
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const canChange = useDocumentCan(CLOSING_KEY, 'update').can;
  const [edits, setEdits] = useState<Edits>();
  const [state, setState] = useState<ClosingState>();
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(description, edits.draft, (field) => t(field.title)),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(CLOSING_KEY, id);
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
    announceDataChange({ scopes: [`documents/${CLOSING_KEY}`] });
  }, [api, description, edits, id, problems, submission, t]);

  return (
    <DocumentRecordDrawer
      type={CLOSING_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      icon={CLOSING_ICON}
      list={{ label: t('accountingClosing.title'), to: listTo }}
      recordHref={(other) =>
        `${listPath}/${encodeURIComponent(other)}${search}`
      }
      title={({ record }) => textOf(record.number) || textOf(record.title)}
      badges={(current) => (
        <>
          <JobBadge
            status={textOf(current.record.gleProcessingStatus)}
            state={current.record.status === 'approved' ? state : undefined}
          />
        </>
      )}
      blocks={[
        'quickActions',
        'progress',
        'approval',
        'assignments',
        'owner',
        'attachments',
      ]}
      comments
      fieldLabel={(name) => {
        const field = description
          ? formFields(description).find((item) => item.name === name)
          : undefined;
        return field && !field.common
          ? t(field.title)
          : t(`documents.columns.${name}`, { defaultValue: name });
      }}
      tabs={[
        {
          value: 'info',
          label: t('accountingClosing.infoTab'),
          fields: description
            ? formFields(description).map((field) => field.name)
            : [],
          content: (page) => {
            return (
              <InfoTab
                page={page}
                description={description}
                edits={edits}
                onEdit={setEdits}
                canChange={canChange}
                onState={setState}
              />
            );
          },
        },
        {
          value: 'ledger',
          label: t('accountingDocument.ledger.tab'),
          // The voucher posts by its own path, so a draft has no preview of entries to ask for (the route would answer 404).
          content: (page) =>
            textOf(page.bundle.record.status) === 'draft' ? (
              <p className='text-sm text-muted-foreground'>
                {t('accountingClosing.entriesDraft')}
              </p>
            ) : (
              <LedgerTab
                kind='closing'
                type={CLOSING_KEY}
                recordId={id}
                status={textOf(page.bundle.record.status)}
                version={page.refreshKey}
                dirty={dirty}
              />
            ),
        },
      ]}
      frame='document'
      ledgerType={CLOSING_KEY}
      draftHasPreview={false}
      dirtyCount={
        description && edits ? countEdited(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${CLOSING_KEY}`]}
    />
  );
}

/** A period closing voucher's drawer over its list: the head, the progress of the job and the entries tab. */
export function ClosingRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <ClosingRecord key={id} id={id} />;
}
