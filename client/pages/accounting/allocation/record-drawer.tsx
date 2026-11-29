import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { DocumentTypeDescription } from '#components/document-list';
import { recordPath, withoutRecordTab } from '#components/record-page/model';
import type { RecordPageContextValue } from '#components/record-page/context';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';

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
import { ALLOCATION_ICON, ALLOCATION_KEY, ALLOCATION_PATH } from './config.js';
import { AllocationFields } from './fields.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/** How many cells and rows differ from what is saved. */
const countEdited = (base: CatalogDraft, draft: CatalogDraft): number =>
  Object.keys(draft.values).filter(
    (name) => (draft.values[name] ?? '') !== (base.values[name] ?? ''),
  ).length +
  Object.keys(draft.lines).filter(
    (key) =>
      JSON.stringify(draft.lines[key]?.map((row) => row.values)) !==
      JSON.stringify(base.lines[key]?.map((row) => row.values)),
  ).length;

function InfoTab({
  page,
  description,
  edits,
  onEdit,
  recordId,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly recordId: string;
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
  return (
    <div data-slot='allocation-info-tab'>
      <AllocationFields
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='allocation'
        recordId={recordId}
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

function AllocationRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ALLOCATION_KEY}`,
  );
  const description = described.data?.data;
  const links = useCatalogLinks('accounting');
  const listPath =
    links.listPath(ALLOCATION_KEY) ?? `/accounting${ALLOCATION_PATH}`;
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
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
    const path = recordPath(ALLOCATION_KEY, id);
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
    announceDataChange({ scopes: [`documents/${ALLOCATION_KEY}`] });
  }, [api, description, edits, id, problems, submission, t]);

  return (
    <DocumentRecordDrawer
      type={ALLOCATION_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      icon={ALLOCATION_ICON}
      list={{ label: t('accounting.costCenterAllocation.title'), to: listTo }}
      recordHref={(other) => `${listPath}/${encodeURIComponent(other)}${search}`}
      title={({ record }) => textOf(record.number) || textOf(record.title)}
      blocks={['quickActions', 'approval', 'owner', 'attachments']}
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
          label: t('accounting.costCenterAllocation.screen.infoTab'),
          fields: description
            ? formFields(description).map((field) => field.name)
            : [],
          content: (page) => (
            <InfoTab
              page={page}
              description={description}
              edits={edits}
              onEdit={setEdits}
              recordId={id}
            />
          ),
        },
      ]}
      cancelNote={({ record }) =>
        record.status === 'approved'
          ? t('accounting.costCenterAllocation.screen.cancelNote')
          : null
      }
      frame='document'
      dirtyCount={description && edits ? countEdited(edits.base, edits.draft) : 0}
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${ALLOCATION_KEY}`]}
    />
  );
}

/** A cost centre allocation's drawer over its list: the head, the shares and, once approved, the cancel button. */
export function AllocationRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <AllocationRecord key={id} id={id} />;
}
