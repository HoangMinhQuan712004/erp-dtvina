import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck, PackageMinus, Undo2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useParams } from 'react-router';

import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import type { DocumentTypeDescription } from '#components/document-list';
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
import { useIsMobile } from '#hooks/use-mobile';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { useVisibleDescription } from '#lib/visible-type';
import { useFeatureOff } from '#lib/features';

import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { editedCells } from '../../purchasing/model.js';
import { StockLedgerTab } from '../../stock/ledger-tab.js';
import { useStockLedgerRows } from '../../stock/ledger-rows.js';
import { JOB_CARD_KEY, JOB_CARD_PATH } from '../job-card/model.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH } from '../work-order/model.js';
import { restoreLines } from './restore-lines.js';
import { readTicks, tickedOf, withTicks, writeTicks } from './ticks.js';
import { PaperViewLeft, PaperViewLinks, PaperViewMain } from './view.js';
import { StatusBadge } from '#components/status-badge';
import { PaperChip } from './status.js';
import { PaperFields } from './fields.js';
import {
  ENTRY_KEY,
  kindOfRecord,
  PAPER_PATH,
  TRANSFER_KEY,
  type PaperType,
} from './model.js';

const EDITABLE = new Set(['draft', 'returned', 'review']);

/** The draft with `picked` of its lines as the ticks kept say. */
const shownWith = (
  draft: CatalogDraft,
  ticks: readonly string[],
): CatalogDraft => ({
  ...draft,
  lines: { ...draft.lines, items: withTicks(draft.lines.items ?? [], ticks) },
});

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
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

function PaperTab({
  type,
  page,
  gate,
  description,
  edits,
  onEdit,
  ticks,
  onTicks,
}: {
  readonly type: PaperType;
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  /** Of an issue, the lines ticked as picked; `undefined` for a paper that writes every line. */
  readonly ticks: readonly string[] | undefined;
  readonly onTicks: (ticks: readonly string[]) => void;
}): ReactElement {
  const phone = useIsMobile();
  const step = useSubmitStep({
    type,
    recordId: textOf(page.bundle.record.id),
    gate,
    onChanged: page.reload,
  });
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
  const status = textOf(record.status);
  const order = useListData<{ data: { number?: string } }>(
    `documents/${WORK_ORDER_KEY}/records/${encodeURIComponent(textOf(record.workOrderId))}`,
    { active: textOf(record.workOrderId) !== '' },
  );
  if (!description) return <Skeleton className='h-40 w-full' />;

  const stamp = textOf(record.updatedAt);
  const saved = draftOf(description, record);
  const stored = saved;
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const held = kept?.draft ?? stored;
  const draft = ticks ? shownWith(held, ticks) : held;
  const edit = (next: CatalogDraft): void => {
    if (ticks) {
      onTicks(tickedOf(next.lines.items ?? []));
      // A tick alone is no change of the paper: nothing to save.
      if (!kept && changesOf(description, stored, next) === undefined) {
        if (Object.keys(page.errors).length) page.replaceErrors({});
        return;
      }
    }
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    if (Object.keys(page.errors).length) page.replaceErrors({});
  };
  const editable = page.editable && EDITABLE.has(status);
  return (
    <div ref={rootRef} data-slot='paper-tab'>
      <PaperFields
        type={type}
        description={description}
        draft={draft}
        onChange={editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix={`paper-${type}`}
        orderNumber={textOf(order.data?.data.number)}
        bar={
          editable &&
          (kept ||
            (status === 'draft' &&
              (editedCells(stored, held) > 0 ||
                Object.keys(page.errors).length > 0 ||
                (phone && step?.canSubmit))))
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, held),
                pageSaves: true,
                send:
                  phone && step?.canSubmit
                    ? {
                        label: step.label,
                        disabled: step.busy,
                        onSelect: step.send,
                      }
                    : undefined,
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

function PaperRecord({
  type,
  id,
}: {
  readonly type: PaperType;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = useVisibleDescription(type, described.data?.data);
  const path = PAPER_PATH[type];
  const listTo = `${path}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const { session } = useAuthentication();
  const userId = session?.user.id ?? '';
  const [ticked, setTicked] = useState<readonly string[]>(() =>
    readTicks(userId, id),
  );
  const keepTicks = (next: readonly string[]): void => {
    setTicked(next);
    writeTicks(userId, id, next);
  };
  // Only an issue is ticked off: a return, a consumption and an entry write every line they name.
  const short = useFeatureOff('fullEntry');
  const ticking =
    short &&
    type === TRANSFER_KEY &&
    bundle !== undefined &&
    kindOfRecord(bundle.record) !== 'return';
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  /** Writes what was changed; `only` writes that draft instead, as "Xác nhận" does with the ticked lines. */
  const save = useCallback(
    async (only?: CatalogDraft) => {
      if (!description) return;
      const base =
        edits?.base ??
        (only && bundle ? draftOf(description, bundle.record) : undefined);
      const writing = only ?? edits?.draft;
      if (!base || !writing) return;
      const body = changesOf(description, base, writing);
      if (!body) return;
      const target = recordPath(type, id);
      try {
        const saved = await submission.run(
          { path: target, body },
          (key, signal) =>
            api
              .request({
                path: target,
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
        const failed = problems.server(error, writing);
        throw Object.keys(failed).length ? invalidForm(failed, error) : error;
      }
      setEdits(only || !edits ? undefined : { ...edits, base: edits.draft });
      announceDataChange({ scopes: [`documents/${type}`] });
    },
    [api, bundle, description, edits, id, problems, submission, type],
  );

  // The draft as it stood before "Xác nhận" dropped its unticked lines, to put back if the server refuses.
  const beforeSend = useRef<{ all: CatalogDraft; sent: CatalogDraft }>(
    undefined,
  );

  /** "Xác nhận": the draft is saved first; a refusal is shown at its cell. */
  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        // Confirming an issue writes the lines ticked; the others leave the paper, as on a new one.
        let only: CatalogDraft | undefined;
        beforeSend.current = undefined;
        if (ticking && description && bundle) {
          const all = shownWith(
            edits?.draft ?? draftOf(description, bundle.record),
            ticked,
          );
          const rows = all.lines.items ?? [];
          const chosen = rows.filter((row) => row.values.picked === '1');
          if (!chosen.length) {
            pageRef.current?.replaceErrors({
              items: t('manufacturingShort.paper.nothing'),
            });
            return;
          }
          if (chosen.length < rows.length) {
            only = { ...all, lines: { ...all.lines, items: chosen } };
            beforeSend.current = { all, sent: only };
          }
        }
        if (dirty || only) {
          try {
            await save(only);
          } catch {
            toaster.show({
              type: 'error',
              title: t('manufacturingScreens.paper.saveFirstFailed'),
            });
            return;
          }
        }
        void go();
      })();
    },
    onError: (error, fromNew) => {
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const dropped = beforeSend.current;
      beforeSend.current = undefined;
      // Refused: the draft keeps every line and its ticks.
      if (dropped)
        void restoreLines(api, description, type, id, dropped.all.lines)
          .then(() => {
            announceDataChange({ scopes: [`documents/${type}`] });
            page.reload();
          })
          .catch(() => {
            toaster.show({
              type: 'error',
              title: t('manufacturingScreens.paper.saveFirstFailed'),
            });
          });
      // The refusal counts the lines sent: the ticked ones.
      let draft =
        dropped?.sent ?? edits?.draft ?? draftOf(description, bundle.record);
      // A new paper wrote only its ticked lines for the step, so its refusal counts those.
      if (fromNew && ticking) {
        const all = shownWith(draft, ticked);
        const items = (all.lines.items ?? []).filter(
          (row) => row.values.picked === '1',
        );
        draft = { ...all, lines: { ...all.lines, items } };
      }
      const shown = problems.server(error, draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  // A project of short forms opens a confirmed paper on its view (`xem-xuat-nguyen-lieu`, `xem-nhap-thanh-pham`).
  const noStock = useFeatureOff('stock');
  const status = textOf(bundle?.record.status);
  const viewing = short && bundle !== undefined && !EDITABLE.has(status);
  const ledger = useStockLedgerRows(
    `papers/${type}`,
    id,
    status,
    0,
    viewing && !noStock,
  );
  const related = bundle
    ? [...bundle.related.ancestors, ...bundle.related.descendants].filter(
        (item) => !item.forbidden,
      ).length
    : undefined;

  const held = bundle?.record.lines as
    Record<string, readonly unknown[]> | undefined;
  // Materials, not lines: one split over two batches counts once.
  const rows = Array.isArray(held?.items)
    ? new Set(held.items.map((row) => (row as { itemId?: unknown }).itemId))
        .size
    : undefined;
  const kind = bundle ? kindOfRecord(bundle.record) : 'transfer';
  const Icon =
    type === ENTRY_KEY
      ? PackageCheck
      : kind === 'return'
        ? Undo2
        : PackageMinus;
  const title = t(`manufacturingScreens.paper.title.${type}`);

  return (
    <DocumentRecordDrawer
      type={type}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      propertyColumn
      saveInHeader={false}
      icon={Icon}
      tone='amber'
      list={{ label: t(`manufacturingScreens.paper.menu.${type}`), to: listTo }}
      recordHref={(other) => `${path}/${encodeURIComponent(other)}${search}`}
      title={(current) => textOf(current.record.number) || title}
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
          {type === TRANSFER_KEY &&
          !(short && kindOfRecord(current.record) === 'transfer') ? (
            <span className='text-sm text-muted-foreground'>
              {t(
                `manufacturingScreens.paper.kind.${kindOfRecord(current.record)}`,
              )}
            </span>
          ) : null}
          {short &&
          (type === ENTRY_KEY ||
            (type === TRANSFER_KEY &&
              kindOfRecord(current.record) === 'transfer')) &&
          textOf(current.record.status) === 'approved' ? (
            <StatusBadge size='sm' tone='success'>
              {type === ENTRY_KEY
                ? t('manufacturingShort.paperView.received')
                : t('stockShort.view.issued')}
            </StatusBadge>
          ) : (
            <PaperChip status={textOf(current.record.status) || 'draft'} />
          )}
        </>
      )}
      singleStatus={() => true}
      blocks={['quickActions', 'approval', 'assignments', 'owner']}
      comments
      createItems={() => []}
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
          value: 'items',
          label: viewing
            ? t(
                type === ENTRY_KEY
                  ? 'manufacturingShort.paperView.result'
                  : 'manufacturingShort.paperView.materials',
              )
            : t('manufacturingScreens.paper.parts.items'),
          count: viewing && type === ENTRY_KEY ? undefined : rows,
          fields: [
            ...(description
              ? formFields(description).map((field) => field.name)
              : []),
            'lines.items',
            'lines.costs',
          ],
          content: (page) => {
            pageRef.current = page;
            if (viewing && description)
              return (
                <PaperViewMain
                  type={type}
                  page={page}
                  description={description}
                />
              );
            return (
              <PaperTab
                type={type}
                page={page}
                gate={gate}
                description={description}
                edits={edits}
                onEdit={setEdits}
                ticks={ticking ? ticked : undefined}
                onTicks={keepTicks}
              />
            );
          },
        },
        ...(viewing
          ? [
              ...(noStock
                ? []
                : [
                    {
                      value: 'stockLedger',
                      label: t('stockScreens.ledger.tab'),
                      count: ledger.ready ? ledger.rows.length : undefined,
                      content: (page: RecordPageContextValue) => (
                        <StockLedgerTab
                          kind={`papers/${type}`}
                          recordId={id}
                          status={textOf(page.bundle.record.status)}
                          version={0}
                        />
                      ),
                    },
                  ]),
              {
                value: 'links',
                label: t('manufacturingShort.paperView.links'),
                count: related,
                content: (page: RecordPageContextValue) => (
                  <PaperViewLinks
                    page={page}
                    paths={{
                      [WORK_ORDER_KEY]: WORK_ORDER_PATH,
                      [JOB_CARD_KEY]: JOB_CARD_PATH,
                      ...PAPER_PATH,
                    }}
                  />
                ),
              },
            ]
          : []),
      ]}
      {...(viewing
        ? {
            shortView: true,
            sideColumn: false,
            propertyColumn: false,
            frame: 'record' as const,
            leftColumn: (current: RecordPageContextValue) => (
              <PaperViewLeft type={type} page={current} />
            ),
            headerPrintLabel:
              status === 'cancelled'
                ? undefined
                : t('manufacturingShort.paperView.print'),
            printPrimary: true,
          }
        : {})}
      submitGate={gate}
      submitInBarOnPhone
      stateActionsLast
      fillActionsOnPhone
      frame='document'
      dirtyCount={
        description && edits ? editedCells(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={() => save()}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${type}`]}
    />
  );
}

/** A paper's drawer over its list. */
export function PaperRecordPage({
  type,
}: {
  readonly type: PaperType;
}): ReactElement {
  const { id = '' } = useParams();
  return <PaperRecord key={id} type={type} id={id} />;
}
