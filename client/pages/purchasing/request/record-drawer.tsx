import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ClipboardList,
  MessageSquareQuote,
  PackageMinus,
  ShoppingBasket,
  ArrowLeftRight,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useRoutePaths } from '../../accounting/home/use-route-paths.js';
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
import { ENTRY_PATH } from '../../stock/voucher-config.js';
import { ORDER_KEY, ORDER_PATH } from '../config.js';
import { PurchaseLinksTab } from '../links-tab.js';
import {
  editedCells,
  inheritingChanges,
  inheritingDraft,
  relatedDocuments,
} from '../model.js';
import { RequestFields } from './fields.js';
import {
  REQUEST_KEY,
  REQUEST_PATH,
  REQUEST_SCOPES,
  requestViewPath,
  stageOf,
  type RequestView,
} from './model.js';
import { RequestProgress } from './progress.js';
import { RequestViewLeft, RequestViewMain } from './request-view.js';
import { RequestChip } from './status.js';

/** The route of the requests for quotation; "Hỏi giá" is offered only once that page exists. */
const RFQ_ROUTE = ['purchasingRfqs'];
const EDITABLE = new Set(['draft', 'returned', 'review']);
/** What an empty box of a line takes from the head (short form). */
const INHERITED = [
  ['scheduleDate', 'scheduleDate'],
  ['warehouse', 'setWarehouse'],
  ['fromWarehouse', 'setFromWarehouse'],
] as const;
const PROGRESS = new Set([
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
]);

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

interface Made {
  readonly id: string;
  readonly number: string | null;
}

/** "14/12/2026" and "06:00" of a moment, in the person's own time zone, always by the 24-hour clock. */
function momentOf(value: string): { date: string; time: string } {
  const at = new Date(value);
  const two = (part: number): string => String(part).padStart(2, '0');
  return {
    date: `${two(at.getDate())}/${two(at.getMonth() + 1)}/${at.getFullYear()}`,
    time: `${two(at.getHours())}:${two(at.getMinutes())}`,
  };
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

function InfoTab({
  page,
  gate,
  description,
  view,
  edits,
  onEdit,
  canSupply,
}: {
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly view: RequestView | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly canSupply: boolean;
}): ReactElement {
  const phone = useIsMobile();
  const step = useSubmitStep({
    type: REQUEST_KEY,
    recordId: textOf(page.bundle.record.id),
    gate,
    onChanged: page.reload,
  });
  const { t } = useTranslation();
  const noStock = useFeatureOff('stock');
  const shortEntry = useFeatureOff('fullEntry');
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
  if (!description) return <Skeleton className='h-40 w-full' />;

  if (PROGRESS.has(status)) {
    if (!view) return <Skeleton className='h-40 w-full' />;
    return (
      <div data-slot='purchase-request-info-tab'>
        <RequestProgress
          view={view}
          description={description}
          canSupply={canSupply}
          facts={[
            {
              key: 'purpose',
              label: t('purchasingDocs.request.fields.purpose'),
              value: t(`purchasingDocs.options.purpose.${view.purpose}`),
            },
            {
              key: 'needed',
              label: t('purchasingDocs.request.fields.scheduleDate'),
              value: dayText(view.scheduleDate ?? ''),
            },
            ...(!noStock && view.setFromWarehouse
              ? [
                  {
                    key: 'from',
                    label: t('purchasingDocs.request.fields.setFromWarehouse'),
                    value: view.setFromWarehouse.name,
                  },
                ]
              : []),
            ...(!noStock && view.setWarehouse
              ? [
                  {
                    key: 'warehouse',
                    label:
                      view.purpose === 'issue'
                        ? t('purchasingScreens.request.issueWarehouse')
                        : t('purchasingDocs.request.fields.setWarehouse'),
                    value: view.setWarehouse.name,
                  },
                ]
              : []),
          ]}
        />
      </div>
    );
  }

  const stamp = textOf(record.updatedAt);
  const stored =
    shortEntry && EDITABLE.has(textOf(record.status))
      ? inheritingDraft(draftOf(description, record), INHERITED)
      : draftOf(description, record);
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
    if (Object.keys(page.errors).length) page.replaceErrors({});
  };
  const editable = page.editable && EDITABLE.has(status);
  return (
    <div ref={rootRef} data-slot='purchase-request-info-tab'>
      <RequestFields
        description={description}
        draft={draft}
        onChange={editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='purchase-request'
        bar={
          // The bar stands after the first change; a phone keeps it for the one step the head no longer holds.
          editable &&
          (kept ||
            (status === 'draft' &&
              (editedCells(stored, draft) > 0 ||
                Object.keys(page.errors).length > 0 ||
                (phone && step?.canSubmit))))
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, draft),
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

function RequestRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${REQUEST_KEY}`,
  );
  const description = useVisibleDescription(REQUEST_KEY, described.data?.data);
  const listTo = `${REQUEST_PATH}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const shortEntry = useFeatureOff('fullEntry');
  const submission = useSubmission();
  const action = useSubmission();
  const canSupply = useDocumentCan(ORDER_KEY, 'create').can;
  const rfqPath = useRoutePaths(RFQ_ROUTE).get(RFQ_ROUTE[0]);
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const [working, setWorking] = useState(false);
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const read = useListData<{ data: RequestView }>(requestViewPath(id), {
    scopes: REQUEST_SCOPES,
  });
  const view = read.data?.data;
  // A step (confirm, stop, close) moves the status and leaves `updatedAt` as it was, so both are watched.
  const stored = bundle
    ? `${textOf(bundle.record.status)} ${textOf(bundle.record.updatedAt)}`
    : '';
  const reload = read.reload;
  // A save or a step of the record changes the figures and the buttons.
  useEffect(() => {
    if (stored) reload();
  }, [stored, reload]);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = inheritingChanges(
      description,
      edits.base,
      edits.draft,
      shortEntry ? INHERITED : [],
    );
    if (!body) return;
    const path = recordPath(REQUEST_KEY, id);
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
    announceDataChange({ scopes: [`documents/${REQUEST_KEY}`] });
  }, [api, description, edits, id, problems, shortEntry, submission]);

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

  /** A command that makes drafts: once, with its operation key; what it made opens, or is named. */
  const make = async (
    command: 'createOrders' | 'createEntry' | 'createRfq',
    json: Record<string, unknown>,
    openAt: string,
    scope: string,
  ): Promise<void> => {
    if (working) return;
    setWorking(true);
    const path = `${requestViewPath(id)}/${command}`;
    try {
      const made = await action.run({ path, body: json }, (key, signal) =>
        api
          .request<{ data: Made | Made[] }>({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!made) return;
      announceDataChange({
        scopes: [`documents/${scope}`, `documents/${REQUEST_KEY}`],
      });
      reload();
      const list = Array.isArray(made) ? made : [made];
      toaster.show({
        type: 'success',
        title: t('purchasingScreens.request.made', {
          list: list.map((one) => one.number ?? '').join(', '),
        }),
      });
      if (list.length === 1)
        await navigate(`${openAt}/${encodeURIComponent(list[0].id)}`);
    } catch (error) {
      settleSubmission(action, error);
      const failed = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      };
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${failed.reason ?? ''}`, {
          ...failed.metadata,
          defaultValue: t('purchasingScreens.createFailed'),
        }),
      });
    } finally {
      setWorking(false);
    }
  };

  // A project of short forms opens a confirmed request, and one waiting for approval, on its view.
  const viewing =
    shortEntry &&
    view !== undefined &&
    description !== undefined &&
    (PROGRESS.has(textOf(bundle?.record.status)) ||
      textOf(bundle?.record.status) === 'review');

  const locked = (reason: string | null): string | undefined =>
    reason ? t(`purchasingDocs.request.locks.${reason}`) : undefined;

  return (
    <DocumentRecordDrawer
      type={REQUEST_KEY}
      recordId={id}
      width={shortEntry ? DRAWER_WIDTH.shortLines : DRAWER_WIDTH.invoice}
      propertyColumn={!viewing}
      saveInHeader={false}
      icon={ClipboardList}
      tone='orange'
      list={{ label: t('purchasingScreens.request.title'), to: listTo }}
      recordHref={(other) =>
        `${REQUEST_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={(current) => textOf(current.record.number)}
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
          <RequestChip
            stage={stageOf(current.record)}
            purpose={view?.purpose ?? textOf(current.record.purpose)}
            left={
              view?.lines.filter((line) => line.orderedQty < line.qty).length
            }
          />
        </>
      )}
      purpose={() => {
        if (!view?.auto) return null;
        const at = momentOf(view.auto.madeAt);
        return t('purchasingScreens.request.autoNote', {
          time: at.time,
          date: at.date,
          count: view.auto.itemCount,
        });
      }}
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
          value: 'info',
          label: viewing || shortEntry
            ? t('shortForms.purchaseView.needed')
            : t('purchasingScreens.request.lines'),
          count:
            typedLines(viewing ? undefined : edits?.draft.lines.items) ?? view?.lines.length ?? undefined,
          fields: [
            ...(description
              ? formFields(description).map((field) => field.name)
              : []),
            'lines',
          ],
          content: (page) => {
            pageRef.current = page;
            if (viewing)
              return (
                <RequestViewMain
                  view={view}
                  description={description}
                  canSupply={canSupply}
                />
              );
            return (
              <InfoTab
                page={page}
                gate={gate}
                description={description}
                view={view}
                edits={edits}
                onEdit={setEdits}
                canSupply={canSupply}
              />
            );
          },
        },
        {
          value: 'links',
          label: t('purchasingScreens.links.tab'),
          count: bundle ? relatedDocuments(bundle).length : undefined,
          content: (page) => <PurchaseLinksTab bundle={page.bundle} />,
        },
      ]}
      stateActions={(page) => {
        if (!view || !PROGRESS.has(textOf(page.bundle.record.status)))
          return null;
        const { createOrders, createRfq, createEntry } = view.actions;
        // Nothing to make is nothing to draw; a button that waits for something says for what.
        const drawn = (one: { shown: boolean; reason: string | null }) =>
          one.shown &&
          (one.reason === null ||
            one.reason === 'noSupplier' ||
            one.reason === 'noPermission');
        const orderLines = view.lines
          .filter((line) => line.remainingQty > 0 && line.supplier)
          .map((line) => ({ lineId: line.id }));
        const issue = view.purpose === 'issue';
        return (
          <>
            {rfqPath &&
            drawn(createRfq) &&
            createRfq.reason !== 'noPermission' ? (
              <Button
                type='button'
                size='sm'
                variant='outline'
                className='pointer-coarse:h-11'
                disabled={!createRfq.enabled || working}
                onClick={() =>
                  void make('createRfq', {}, rfqPath, 'requestForQuotation')
                }
              >
                <MessageSquareQuote data-icon='inline-start' />
                {t('purchasingScreens.request.rfq')}
              </Button>
            ) : null}
            {drawn(createOrders) ? (
              <Button
                type='button'
                size='sm'
                className='pointer-coarse:h-11'
                disabled={!createOrders.enabled || working}
                title={locked(createOrders.reason)}
                onClick={() =>
                  void make(
                    'createOrders',
                    { lines: orderLines },
                    ORDER_PATH,
                    ORDER_KEY,
                  )
                }
              >
                <ShoppingBasket data-icon='inline-start' />
                {createOrders.count > 1
                  ? t('purchasingScreens.request.makeOrders', {
                      count: createOrders.count,
                    })
                  : t('purchasingScreens.request.makeOrder')}
              </Button>
            ) : null}
            {drawn(createEntry) ? (
              <Button
                type='button'
                size='sm'
                className='pointer-coarse:h-11'
                disabled={!createEntry.enabled || working}
                title={locked(createEntry.reason)}
                onClick={() =>
                  void make('createEntry', {}, ENTRY_PATH, 'stockEntry')
                }
              >
                {issue ? (
                  <PackageMinus data-icon='inline-start' />
                ) : (
                  <ArrowLeftRight data-icon='inline-start' />
                )}
                {issue
                  ? t('purchasingScreens.request.makeIssue')
                  : t('purchasingScreens.request.makeTransfer')}
              </Button>
            ) : null}
          </>
        );
      }}
      submitGate={gate}
      submitInBarOnPhone
      stateActionsLast
      fillActionsOnPhone
      frame={viewing ? 'record' : 'document'}
      {...(viewing
        ? {
            shortView: true,
            sideColumn: false,
            headerPrintLabel: t('purchasingScreens.printRecord'),
            typeLabel: () => 'shortForms.view.types.materialRequest',
            leftColumn: (current: RecordPageContextValue) => (
              <RequestViewLeft view={view} page={current} />
            ),
          }
        : {})}
      dirtyCount={
        description && edits ? editedCells(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={REQUEST_SCOPES}
    />
  );
}

/** A material request's drawer over its list. */
export function RequestRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <RequestRecord key={id} id={id} />;
}
