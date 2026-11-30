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
  draftOf as draftOfRecord,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { invalidForm, useFormProblems } from '../../catalogs/errors.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import type { ScreenConfig, ScreenTabContext } from './types.js';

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
  config,
}: {
  readonly config: ScreenConfig;
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly recordId: string;
}): ReactElement {
  if (!description) return <Skeleton className='h-40 w-full' />;
  const record = page.bundle.record;
  const stamp = textOf(record.updatedAt);
  const stored = draftOfRecord(description, record);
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
  const mayEdit =
    page.editable && (config.editable ? config.editable(record) : true);
  return (
    <div data-slot='doc-screen-info-tab'>
      <config.Fields
        description={description}
        draft={draft}
        onChange={mayEdit ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        people={page.bundle.refs?.users}
        units={page.bundle.refs?.units}
        idPrefix={config.key}
        recordId={recordId}
        record={record}
        onReload={page.reload}
        canChange={page.bundle.permissions.update}
        bar={
          mayEdit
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

function ScreenRecord({
  id,
  config,
}: {
  readonly id: string;
  readonly config: ScreenConfig;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${config.key}`,
  );
  const description = described.data?.data;
  const links = useCatalogLinks('accounting');
  const listPath = links.listPath(config.key) ?? `/accounting${config.path}`;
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
    const body = config.changes
      ? config.changes(description, edits.base, edits.draft)
      : changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local({
      ...problemsOf(description, edits.draft, (field) => t(field.title)),
      ...config.validate?.(description, edits.draft),
    });
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(config.key, id);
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
    announceDataChange({ scopes: [`documents/${config.key}`] });
  }, [api, config, description, edits, id, problems, submission, t]);

  /** The draft a tab shows: the saved record, or what the person changed of it (the same as the information tab's). */
  const draftOf = (page: RecordPageContextValue): CatalogDraft | undefined => {
    if (!description) return undefined;
    const record = page.bundle.record;
    const stamp = textOf(record.updatedAt);
    const stored = draftOfRecord(description, record);
    const kept =
      edits &&
      (edits.stamp === stamp ||
        changesOf(description, edits.base, edits.draft) !== undefined)
        ? edits
        : undefined;
    return kept?.draft ?? stored;
  };
  const tabContext: ScreenTabContext = {
    t,
    description,
    draftOf,
    mayEdit: (page) =>
      page.editable &&
      (config.editable ? config.editable(page.bundle.record) : true),
    edit: (page, next) => {
      if (!description) return;
      const record = page.bundle.record;
      const stamp = textOf(record.updatedAt);
      const stored = draftOfRecord(description, record);
      const kept =
        edits &&
        (edits.stamp === stamp ||
          changesOf(description, edits.base, edits.draft) !== undefined)
          ? edits
          : undefined;
      setEdits({
        stamp: kept?.stamp ?? stamp,
        base: kept?.base ?? stored,
        draft: next,
      });
    },
  };

  return (
    <DocumentRecordDrawer
      type={config.key}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      icon={config.icon}
      list={{ label: t(config.titleKey), to: listTo }}
      recordHref={(other) =>
        `${listPath}/${encodeURIComponent(other)}${search}`
      }
      title={({ record }) =>
        textOf(record.number) ||
        textOf(record.title) ||
        textOf(record.name) ||
        t(config.titleKey)
      }
      blocks={['quickActions', 'approval', 'related', 'owner', 'attachments']}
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
          label: t(config.text.infoTab),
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
              config={config}
            />
          ),
        },
        ...(config.extraTabs?.(tabContext) ?? []),
      ]}
      stateActions={config.stateActions}
      cancelNote={({ record }) =>
        record.status === 'approved' && config.text.cancelNote
          ? t(config.text.cancelNote)
          : null
      }
      frame='document'
      dirtyCount={
        description && edits ? countEdited(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${config.key}`]}
    />
  );
}

/** A B12 record's drawer over its list: the screen's fields in one tab, and the page's own approval, cancel and Nhật ký. */
export function DocRecordScreen({
  config,
}: {
  readonly config: ScreenConfig;
}): ReactElement {
  const { id = '' } = useParams();
  return <ScreenRecord key={id} id={id} config={config} />;
}
