import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useParams } from 'react-router';

import type { SubmitGate } from '#components/approval/submit-actions';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import { recordPath, withoutRecordTab } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { refusalData } from '#lib/refusal-metadata';
import { useVisibleDescription } from '#lib/visible-type';

import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../../pages/catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../../pages/catalogs/form-model.js';
import { editedCells } from '../../../pages/stock/entry/model.js';
import { useMoneyStep, useOwed } from '../cash/use-money-step.js';
import { SlipForm } from './form.js';
import { ISSUE_KIND, RECEIPT_KIND, type SlipKind } from './kinds.js';
import { orderNumberOf, writtenLines } from './model.js';
import { useRefusal } from './use-refusal.js';
import { SlipViewLeft, SlipViewMain } from './view.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/** A draft is written, anything later is read. */
const isDraft = (status: string): boolean =>
  status === 'draft' || status === 'returned';

function InfoTab({
  kind,
  page,
  description,
  edits,
  onEdit,
  notices,
}: {
  readonly kind: SlipKind;
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly notices: readonly string[];
}): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const errors = page.errors;
  const seenRef = useRef(errors);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const count = Object.keys(errors).length;
    if (count && count >= Object.keys(before).length)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  if (!description) return <Skeleton className='h-40 w-full' />;
  const record = page.bundle.record;
  if (!page.editable || !isDraft(textOf(record.status)))
    return <SlipViewMain kind={kind} page={page} description={description} />;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const dirty =
    kept !== undefined &&
    changesOf(description, kept.base, kept.draft) !== undefined;
  return (
    <div ref={rootRef} data-slot='goods-slip-info-tab' className='contents'>
      <SlipForm
        kind={kind}
        description={description}
        draft={draft}
        onChange={(next) => {
          onEdit({
            stamp: kept?.stamp ?? stamp,
            base: kept?.base ?? stored,
            draft: next,
          });
          if (Object.keys(page.errors).length) page.replaceErrors({});
        }}
        problems={page.errors}
        notices={notices}
        refs={page.bundle.refs?.catalogs}
        idPrefix='goods-slip'
        orderNumber={orderNumberOf(kind, page)}
        counted={dirty ? null : Number(record.totalAmount ?? 0)}
        bar={{
          onSave: () => void page.save(),
          busy: page.saving,
          pageSaves: true,
          onDiscard: () => {
            onEdit(undefined);
            page.replaceErrors({});
          },
        }}
      />
    </div>
  );
}

function SlipRecord({
  kind,
  id,
}: {
  readonly kind: SlipKind;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${kind.key}`,
  );
  const description = useVisibleDescription(kind.key, described.data?.data);
  const problems = useFormProblems(description);
  const refusal = useRefusal(kind, problems.server);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [notices, setNotices] = useState<readonly string[]>([]);
  const recordRead = useRecordRead(kind.key, id);
  const bundle = recordRead.data?.data;
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const draft = writtenLines(edits.draft);
    const body = changesOf(description, edits.base, draft);
    if (!body) return;
    setNotices([]);
    const found = problems.local(
      problemsOf(description, draft, (field) => t(field.title)),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(kind.key, id);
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
      const { shown, homeless } = refusal(error, edits.draft);
      setNotices(homeless);
      throw Object.keys(shown).length ? invalidForm(shown, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${kind.key}`] });
  }, [api, description, edits, id, kind, problems, refusal, submission, t]);

  /** Confirming saves what was typed first. A refusal stands at its cell; one with no cell here, at the head of the form. */
  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        setNotices([]);
        if (dirty) {
          try {
            await save();
          } catch {
            toaster.show({
              type: 'error',
              title: t('dtvGoods.form.saveFirstFailed'),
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
      const { shown, homeless } = refusal(
        error,
        edits?.draft ?? draftOf(description, bundle.record),
      );
      const reason = (error as { reason?: string } | null)?.reason ?? '';
      const said = homeless.length
        ? homeless
        : Object.keys(shown).length
          ? []
          : [
              t(`docs.errors.${reason}`, {
                ...refusalData(error),
                defaultValue: t('approval.submit.failed'),
              }),
            ];
      setNotices(said);
      page.replaceErrors(shown);
      // The form that shows the notices is there only while the slip is written.
      return page.editable;
    },
  };

  const status = textOf(bundle?.record.status);
  const viewing = Boolean(status) && !isDraft(status);
  const money = useMoneyStep(useOwed(kind.key, id, status));
  return (
    <DocumentRecordDrawer
      type={kind.key}
      recordId={id}
      read={recordRead}
      width={DRAWER_WIDTH.invoice}
      propertyColumn={!viewing}
      saveInHeader={false}
      icon={kind.icon}
      list={{
        label: t(`dtvGoods.${kind.key}.title`),
        to: `${kind.path}${withoutRecordTab(search)}`,
      }}
      recordHref={(other) =>
        `${kind.path}/${encodeURIComponent(other)}${search}`
      }
      title={({ record }) => textOf(record.number)}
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
        {
          value: 'info',
          label: t(`dtvGoods.${kind.key}.lines.items`),
          count:
            typedLines(viewing ? undefined : edits?.draft.lines.items) ??
            (description && bundle
              ? draftOf(description, bundle.record).lines.items?.length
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
                kind={kind}
                page={page}
                description={description}
                edits={edits}
                onEdit={setEdits}
                notices={notices}
              />
            );
          },
        },
      ]}
      submitGate={gate}
      frame={viewing ? 'record' : 'document'}
      dirtyCount={
        description && edits ? editedCells(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => {
        setEdits(undefined);
        setNotices([]);
      }}
      // The order's progress moves with the slip.
      watch={[`documents/${kind.key}`, `documents/${kind.order}`]}
      {...(viewing
        ? {
            shortView: true,
            sideColumn: false,
            leftColumn: (page: RecordPageContextValue) => (
              <SlipViewLeft kind={kind} page={page} description={description} />
            ),
            typeLabel: () => `dtvGoods.${kind.key}.title`,
            stateSteps: () => money,
          }
        : {})}
    />
  );
}

export function ReceiptRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <SlipRecord key={id} kind={RECEIPT_KIND} id={id} />;
}
export function IssueRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <SlipRecord key={id} kind={ISSUE_KIND} id={id} />;
}
