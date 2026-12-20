import {
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useParams } from 'react-router';

import { CutText } from '#components/cut-text';
import type { DocumentTypeDescription } from '#components/document-list';
import type { DocMetaItem } from '#components/document-form';
import type { SubmitGate } from '#components/approval/submit-actions';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';

import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { QUALITY_KEY, QUALITY_PATH } from './config.js';
import { QualityFields } from './fields.js';
import { editedCells } from './model.js';
import { useVisibleDescription } from '#lib/visible-type';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/** The form's own checks run on the page's names of the fields (`problemsOf`); a stock count has no rule beyond the required cells. */
const HEAD_RULES = {
  key: QUALITY_KEY,
  columns: [],
} as never;

function InfoTab({
  page,
  description,
  edits,
  onEdit,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
}): ReactElement {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const errors = page.errors;
  const seenRef = useRef(errors);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const fields = Object.keys(errors);
    if (fields.length && fields.length >= Object.keys(before).length)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  const record = page.bundle.record;
  if (!description) return <Skeleton className='h-40 w-full' />;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft): void => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    if (Object.keys(page.errors).length) {
      const found = problemsOf(
        description,
        next,
        (field) => field.name,
        HEAD_RULES,
      );
      const still = Object.fromEntries(
        Object.entries(page.errors).filter(([path]) => found[path]),
      );
      if (Object.keys(still).length !== Object.keys(page.errors).length)
        page.replaceErrors(still);
    }
  };
  const status = textOf(record.status);
  const facts: DocMetaItem[] = [
    {
      key: 'result',
      label: t('stockQuality.fields.inspectionStatus'),
      value: textOf(record.inspectionStatus)
        ? t(`stockQuality.options.inspectionStatus.${textOf(record.inspectionStatus)}`)
        : '-',
      strong: true,
    },
    {
      key: 'item',
      label: t('stockQuality.fields.itemCode'),
      value: textOf(record.itemName),
    },
    {
      key: 'voucher',
      label: t('stockQuality.fields.referenceName'),
      value: textOf(record.referenceNumber),
    },
    {
      key: 'date',
      label: t('stockQuality.fields.reportDate'),
      value: dayText(textOf(record.reportDate)),
    },
  ];
  return (
    <div ref={rootRef} data-slot='stock-quality-info-tab'>
      <QualityFields
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        users={page.bundle.refs?.users}
        idPrefix='stock-quality'
        status={status}
        facts={facts}
        cancelledNote={t('stockQuality.cancelled')}
        bar={
          page.editable
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, draft),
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

function QualityRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${QUALITY_KEY}`,
  );
  const description = useVisibleDescription(QUALITY_KEY, described.data?.data);
  const listTo = `${QUALITY_PATH}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(
        description,
        edits.draft,
        (field) => t(field.title),
        HEAD_RULES,
      ),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(QUALITY_KEY, id);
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
    announceDataChange({ scopes: [`documents/${QUALITY_KEY}`] });
  }, [api, description, edits, id, problems, submission, t]);

  /** "Xác nhận": the draft is saved first, then the server approves it; a refusal (no sample, a reading with no result) shows at its cell. */
  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        if (dirty) {
          try {
            await save();
          } catch {
            toaster.show({
              type: 'error',
              title: t('stockQuality.saveFirstFailed'),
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
      const shown = problems.server(
        error,
        edits?.draft ?? draftOf(description, bundle.record),
      );
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  return (
    <DocumentRecordDrawer
      type={QUALITY_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      propertyColumn
      saveInHeader={false}
      purpose={({ record }) =>
        textOf(record.status) !== 'draft' && textOf(record.remarks) ? (
          <CutText text={textOf(record.remarks)} lines={1} />
        ) : (
          ''
        )
      }
      icon={ShieldCheck}
      list={{ label: t('stockQuality.screens.title'), to: listTo }}
      recordHref={(other) =>
        `${QUALITY_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={({ record }) => textOf(record.number)}
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
        </>
      )}
      blocks={[
        'quickActions',
        'progress',
        'approval',
        'assignments',
        'related',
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
          // Rule 33: the first tab is named for the main content with its count.
          label: t('stockQuality.lines.title'),
          count:
            edits?.draft.lines.readings?.length ??
            (description && bundle
              ? draftOf(description, bundle.record).lines.readings?.length
              : undefined),
          fields: [
            ...(description
              ? formFields(description).map((field) => field.name)
              : []),
            'lines',
          ],
          content: (page) => {
            pageRef.current = page;
            return (
              <InfoTab
                page={page}
                description={description}
                edits={edits}
                onEdit={setEdits}
              />
            );
          },
        },
      ]}
      submitGate={gate}
      frame='document'
      dirtyCount={
        description && edits ? editedCells(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${QUALITY_KEY}`]}
    />
  );
}

function BundleReport({
  bundle,
  onBundle,
}: {
  readonly bundle: RecordPageBundle;
  readonly onBundle: (bundle: RecordPageBundle) => void;
}): null {
  useEffect(() => onBundle(bundle), [bundle, onBundle]);
  return null;
}

/** A stock count's drawer over its list: the counting table, the stock ledger and the entries. */
export function QualityRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <QualityRecord key={id} id={id} />;
}
