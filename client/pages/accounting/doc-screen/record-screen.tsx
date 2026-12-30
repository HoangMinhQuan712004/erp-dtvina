import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import { CutText } from '#components/cut-text';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { DocumentTypeDescription } from '#components/document-list';
import { recordPath, withoutRecordTab } from '#components/record-page/model';
import type { RecordPageContextValue } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { StatusBadge } from '#components/status-badge';
import { useFeatureOff } from '#lib/features';

import { useMachine } from '../../manufacturing/short/machine.js';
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
  onRows,
}: {
  readonly config: ScreenConfig;
  readonly onRows: (rows: number | undefined) => void;
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly recordId: string;
}): ReactElement {
  const record0 = page.bundle.record;
  const rows =
    description && config.mainCount
      ? config.mainCount(edits?.draft ?? draftOfRecord(description, record0))
      : undefined;
  useEffect(() => onRows(rows), [onRows, rows]);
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
  const listPath = config.base
    ? `${config.base}${config.path}`
    : (links.listPath(config.key) ?? `/accounting${config.path}`);
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  // The number of the first tab, told by the tab itself once it has drawn the draft it shows.
  const [mainRows, setMainRows] = useState<number>();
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
  const booksOff = useFeatureOff('accounting');
  const short = useFeatureOff('fullEntry');
  const assetsOff = useFeatureOff('fixedAssets');
  const typeWord = (short && config.shortTitleKey) || config.titleKey;
  // One read with the page under it, so the record is known in the same render and nothing draws twice.
  const recordRead = useRecordRead(config.key, id);
  const bundle = recordRead.data?.data;
  const status = textOf(bundle?.record.status);
  // A record that is no longer a draft opens on its view.
  const view =
    config.view &&
    short &&
    (booksOff || !config.view.booksOffOnly) &&
    status &&
    status !== 'draft'
      ? config.view
      : undefined;
  // A short asset draft is filled and confirmed on its facts tab: it opens there, and its own bar holds the send step.
  const assetDraft = short && config.key === 'asset' && status === 'draft';
  // A card stands first on the work of its station; with no station that tab waits behind the movements.
  const machine = useMachine(
    'asset',
    id,
    short && !assetsOff && config.key === 'asset',
  );
  const atStation = Boolean(machine?.station);
  const movements = useListData<{ data: readonly unknown[] }>(
    `assets/${encodeURIComponent(id)}/movements`,
    { active: short && !assetsOff && config.key === 'asset' && id !== '' },
  ).data?.data;
  const inUse =
    short &&
    config.key === 'asset' &&
    status === 'approved' &&
    textOf(bundle?.record.assetStatus) === 'submitted';
  const tabContext: ScreenTabContext = {
    t,
    booksOff,
    machines: short && !assetsOff,
    workCount: machine?.work.length || undefined,
    movementCount: movements?.length || undefined,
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
      read={recordRead}
      width={DRAWER_WIDTH.invoice}
      // The frame owns the band above the tabs, the property column and the bar (record-layout.md rules 27, 34, 37).
      propertyColumn
      saveInHeader={false}
      ledgerType={config.ledger ? config.key : undefined}
      // Rule 38: the title a person typed, on one line cut with CutText.
      purpose={({ record }) => {
        const title = textOf(record.title);
        return title && title !== textOf(record.number) ? (
          <CutText text={title} lines={1} />
        ) : (
          ''
        );
      }}
      icon={config.icon}
      badges={(current) => (
        <>
          {config.stateBadge?.(current.record)}
          {inUse ? (
            <StatusBadge tone='success' size='sm'>
              {t('stockUi.item.inUse')}
            </StatusBadge>
          ) : null}
        </>
      )}
      // "Đang dùng" says it: no second "Đã xác nhận".
      singleStatus={() => inUse}
      list={{ label: t(typeWord), to: listTo }}
      // A card's draft is headed as its view is: the machine's name, its number beside it.
      typeLabel={
        assetDraft
          ? () => textOf(bundle?.record.number)
          : short
            ? config.shortTitleKey
            : undefined
      }
      recordHref={(other) =>
        `${listPath}/${encodeURIComponent(other)}${search}`
      }
      title={({ record }) =>
        (assetDraft ? config.view?.title?.(record) : '') ||
        textOf(record.number) ||
        textOf(record.title) ||
        textOf(record.name) ||
        t(typeWord)
      }
      blocks={['quickActions', 'approval', 'assignments', 'related', 'owner']}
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
        // A tab that says `first` stands before the record's own.
        ...(config.extraTabs?.(tabContext) ?? []).filter(
          (tab) => 'first' in tab && !assetDraft && atStation,
        ),
        view && description
          ? {
              value: 'info',
              label: t(view.tab.labelKey),
              // Project edition: dtvina, the number of movements stands on the tab of movements only.
              count:
                view.tab.labelKey === 'accounting.assetScreen.movementsTab'
                  ? tabContext.movementCount
                  : undefined,
              content: (page: RecordPageContextValue) =>
                view.tab.main(page, description),
            }
          : {
              value: 'info',
              label: t(
                booksOff && config.text.infoTabBooksOff
                  ? config.text.infoTabBooksOff
                  : config.text.infoTab,
              ),
              count: mainRows,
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
                  onRows={setMainRows}
                />
              ),
            },
        ...(config.extraTabs?.(tabContext) ?? []).filter(
          (tab) =>
            !view?.tab.hides?.includes(tab.value) &&
            (assetDraft || !('first' in tab) || !atStation),
        ),
        ...(config.ledger && !booksOff
          ? [
              {
                value: 'ledger',
                label: t('accountingDocument.ledger.tab'),
                content: (page: RecordPageContextValue) => (
                  <LedgerTab
                    type={config.key}
                    recordId={id}
                    status={textOf(page.bundle.record.status)}
                    version={page.refreshKey}
                    dirty={dirty}
                  />
                ),
              },
            ]
          : []),
      ]}
      stateActions={config.stateActions}
      {...(assetDraft ? { submitInBar: true } : {})}
      frame='document'
      dirtyCount={
        description && edits ? countEdited(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${config.key}`]}
      {...(view && description
        ? {
            shortView: true,
            propertyColumn: false,
            sideColumn: false,
            frame: 'record' as const,
            leftColumn: (current: RecordPageContextValue) =>
              view.left(current, description),
            // A machine card's head also holds "Báo máy ngừng" and "Điều chuyển": "In" waits under "…" (mock noi-8), or
            // the three make two rows on a tablet.
            ...(atStation ? {} : { headerPrintLabel: t('print.button') }),
            typeLabel: () => view.typeLabel(bundle?.record ?? {}),
            ...(view.title
              ? {
                  title: ({ record }: RecordPageBundle) =>
                    view.title?.(record) ?? '',
                }
              : {}),
          }
        : {})}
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
