import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Factory, PackageCheck, PackageMinus, SquarePen } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import type { DocumentStatus } from '#components/document-status';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import type { RecordCreateItem } from '#components/record-page/record-page';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import { Skeleton } from '#components/ui/skeleton';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { useVisibleDescription } from '#lib/visible-type';

import { useWorkOrderParts } from '../../../project/dtvina/work-order/use-work-order-parts.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { JOB_CARD_KEY, JOB_CARD_PATH } from '../job-card/model.js';
import {
  CONSUMPTION_KEY,
  CONSUMPTION_PATH,
  ENTRY_KEY,
  newPaperPath,
  TRANSFER_KEY,
} from '../paper/model.js';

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
import { useBuyForOrder } from './buy.js';
import { WorkOrderFields, type WorkOrderPart } from './fields.js';
import {
  IssueButton,
  WorkOrderOverviewTab,
  type WorkOrderOverview,
} from './overview.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH, WORKING_STATUSES } from './model.js';
import { WorkOrderChip } from './status.js';
import { operationsDone, worksOnPhone } from './model.js';
import { viewableCount } from '../../purchasing/model.js';
import {
  currentStep,
  isMultiRecord,
  rowsOf as linesOf,
  toReceive,
} from './multi-model.js';
import { HeaderStepContext } from './header-step.js';
import { OutputSheet, ReceiveSheet } from './multi-sheets.js';
import type { FlowStep } from '../flow/model.js';
import { PapersTab } from './papers-tab.js';
import { WorkOrderViewLeft, WorkOrderViewMain } from './view.js';

const EDITABLE = new Set(['draft', 'returned', 'review']);

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

function WorkOrderTab({
  part,
  page,
  gate,
  description,
  edits,
  onEdit,
}: {
  readonly part: WorkOrderPart;
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
}): ReactElement {
  const phone = useIsMobile();
  const step = useSubmitStep({
    type: WORK_ORDER_KEY,
    recordId: textOf(page.bundle.record.id),
    gate,
    onChanged: page.reload,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const buy = useBuyForOrder();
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
    if (Object.keys(page.errors).length) page.replaceErrors({});
  };
  const editable = page.editable && EDITABLE.has(status);
  return (
    <div ref={rootRef} data-slot='work-order-tab'>
      <WorkOrderFields
        description={description}
        draft={draft}
        onChange={editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix={`work-order-${part}`}
        part={part}
        record={record}
        orderId={textOf(record.id)}
        onBuy={
          editable
            ? (items) => {
                void (async () => {
                  // The order as typed is what is bought for: a draft that cannot be saved buys nothing.
                  if (kept) await page.save();
                  await buy(textOf(record.id), items);
                })().catch(() => undefined);
              }
            : undefined
        }
        // One foot for the drawer: every mounted tab draws this form, and each bar would stand under the last.
        bar={
          part !== 'operations' &&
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

function WorkOrderRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${WORK_ORDER_KEY}`,
  );
  const description = useVisibleDescription(
    WORK_ORDER_KEY,
    described.data?.data,
  );
  const listTo = `${WORK_ORDER_PATH}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const allowed = new Set<string>([
    ...(useDocumentCan(TRANSFER_KEY, 'create').can ? [TRANSFER_KEY] : []),
    ...(useDocumentCan(ENTRY_KEY, 'create').can ? [ENTRY_KEY] : []),
    ...(useDocumentCan(CONSUMPTION_KEY, 'create').can ? [CONSUMPTION_KEY] : []),
    ...(useDocumentCan(JOB_CARD_KEY, 'create').can ? [JOB_CARD_KEY] : []),
  ]);
  // The consumption paper is offered only while the setting for it is on (the overview says so).
  const usage = useListData<{ data: WorkOrderOverview }>(
    `manufacturing/workOrders/${encodeURIComponent(id)}/overview`,
    { active: id !== '' },
  );
  const consumes = usage.data?.data.materialConsumption === true;
  // A paper whose work is someone else's is not offered; its holder is named instead.
  const work = usage.data?.data.work;
  const papers = usage.data?.data.papers;
  const writes = (type: string): boolean =>
    allowed.has(type) &&
    (type === TRANSFER_KEY
      ? work?.transfer?.may !== false
      : type !== ENTRY_KEY || work?.entry?.may !== false);
  // "Nhập thành phẩm" of an order of several items: one sheet, one paper for each item.
  const [receiving, setReceiving] = useState(false);
  // On a phone "Ghi sản lượng" stands at the foot, for the operation to write on now.
  const [reporting, setReporting] = useState<FlowStep>();
  const [edits, setEdits] = useState<Edits>();
  // Project edition: dtvina, "Ghi sản lượng", "Kiểm chất lượng" and the broken machines.
  const dtv = useWorkOrderParts(id);
  // One read with the page under it, so the record is known in the same render and nothing draws twice.
  const recordRead = useRecordRead(WORK_ORDER_KEY, id);
  const bundle = recordRead.data?.data;
  const short = useFeatureOff('fullEntry');
  const phone = useIsMobile();
  // Who may write a bill of materials runs the workshop ("Quản lý"); anyone else opens the order on a phone to work it.
  const manages = useDocumentCan('bom', 'create').can;
  // The work screen is for whoever records on a job card; the storekeeper reads the order and issues from it.
  const works = useDocumentCan(JOB_CARD_KEY, 'update').can;
  const mayRecord = useDocumentCan(JOB_CARD_KEY, 'create').can;
  const navigate = useNavigate();
  // A draft or a returned order stays the input form; anything past it, one waiting for approval included, opens on the
  // view (`view.tsx`): the approver reads what is made, how many and by when.
  // An order of several items is read on the view in either edition: the full form holds one item.
  const multi = bundle !== undefined && isMultiRecord(bundle.record);
  const viewing =
    bundle !== undefined &&
    (short || multi) &&
    (!['draft', 'returned'].includes(textOf(bundle.record.status)) ||
      (bundle.record.status === 'returned' && !bundle.permissions.update));
  // An order of several items has no work screen of its own: its view is the phone's too.
  const atWork =
    viewing &&
    !multi &&
    phone &&
    !manages &&
    works &&
    !operationsDone(bundle.record) &&
    worksOnPhone(
      bundle.record,
      (bundle.record.lines as Record<string, readonly unknown[]> | undefined)
        ?.operations?.length ?? 0,
    );
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const path = recordPath(WORK_ORDER_KEY, id);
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
    announceDataChange({ scopes: [`documents/${WORK_ORDER_KEY}`] });
  }, [api, description, edits, id, problems, submission]);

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
              title: t('manufacturingScreens.workOrder.saveFirstFailed'),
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

  const held = bundle?.record.lines as
    Record<string, readonly unknown[]> | undefined;
  const countOf = (rows: unknown): number | undefined =>
    Array.isArray(rows) ? rows.length : undefined;
  const withOperations = bundle?.record.withOperations === true;
  // Material left in the workshop: moved there, less what was given back and what the manufacture used (`get_returnable_qty`).
  const hasMaterialToReturn = (record: Record<string, unknown>): boolean => {
    const rows = (record.lines as Record<string, unknown> | undefined)?.items;
    return (
      Array.isArray(rows) &&
      rows.some(
        (row: Record<string, unknown>) =>
          Number(row.transferredQty ?? 0) -
            Number(row.returnedQty ?? 0) -
            Number(row.consumedQty ?? 0) >
          1e-9,
      )
    );
  };
  const rowsOf = (
    record: Record<string, unknown>,
    key: string,
  ): readonly Record<string, unknown>[] =>
    (
      record.lines as
        Record<string, readonly Record<string, unknown>[]> | undefined
    )?.[key] ?? [];
  const needsMaterial = (record: Record<string, unknown>): boolean =>
    !record.skipTransfer &&
    rowsOf(record, 'items').some(
      (row) =>
        Number(row.transferredQty ?? 0) < Number(row.requiredQty ?? 0) - 1e-9,
    );
  // Something to receive now: the last operation has recorded more than was received; without operations, the material
  // has gone out or the order needs none issued.
  const canReceive = (record: Record<string, unknown>): boolean => {
    if (isMultiRecord(record))
      return linesOf(record, 'products').some(
        (product) => toReceive(record, product) > 0,
      );
    const operations = rowsOf(record, 'operations');
    if (operations.length > 0)
      return (
        Math.min(...operations.map((row) => Number(row.completedQty ?? 0))) >
        Number(record.producedQty ?? 0)
      );
    const items = rowsOf(record, 'items');
    return (
      Boolean(record.skipTransfer) ||
      !items.length ||
      items.some((row) => Number(row.transferredQty ?? 0) > 0)
    );
  };
  const createItems = (
    current: RecordPageBundle,
  ): readonly RecordCreateItem[] => {
    const status = textOf(current.record.status);
    const order = textOf(current.record.id);
    // "Return Components" shows only once the order is completed or closed, and only while material is left in the workshop
    // (work_order.js:340-352); every other paper is for an order that is still open.
    if (['completed', 'closed'].includes(status))
      return allowed.has(TRANSFER_KEY) && hasMaterialToReturn(current.record)
        ? [
            {
              key: 'return',
              label: t('manufacturingScreens.workOrder.create.return'),
              to: newPaperPath('return', order),
            },
          ]
        : [];
    if (!(WORKING_STATUSES as readonly string[]).includes(status)) return [];
    // In the view, issuing is a button of the head, and so is receiving once there is something to receive; before that,
    // receiving early stays in this menu, as ERPNext allows it.
    const items = (
      [
        ['transfer', 'issue', TRANSFER_KEY],
        ['additional', 'additional', TRANSFER_KEY],
        ['entry', 'entry', ENTRY_KEY],
      ] as const
    )
      .filter(
        ([kind, , type]) =>
          writes(type) &&
          !(
            viewing &&
            (kind === 'transfer' ||
              (kind === 'entry' && canReceive(current.record)))
          ),
      )
      .map(([kind, key]) => ({
        key,
        label: t(`manufacturingScreens.workOrder.create.${key}`),
        to: newPaperPath(kind, order),
      }));
    const more =
      withOperations && !dtv.noCards && allowed.has(JOB_CARD_KEY)
        ? [
            {
              key: 'jobCard',
              label: t('manufacturingScreens.workOrder.create.jobCard'),
              to: `${JOB_CARD_PATH}/new?${new URLSearchParams({ source: `workOrder:${order}` })}`,
            },
          ]
        : [];
    return consumes && allowed.has(CONSUMPTION_KEY)
      ? [
          ...items,
          ...more,
          {
            key: 'consumption',
            label: t('manufacturingScreens.workOrder.create.consumption'),
            to: `${CONSUMPTION_PATH}/new?${new URLSearchParams({ source: `workOrder:${order}` })}`,
          },
        ]
      : [...items, ...more];
  };

  const headerStep =
    viewing &&
    !atWork &&
    !!bundle &&
    (WORKING_STATUSES as readonly string[]).includes(
      textOf(bundle.record.status),
    ) &&
    ((writes(TRANSFER_KEY) && needsMaterial(bundle.record)) ||
      (writes(ENTRY_KEY) && canReceive(bundle.record)) ||
      dtv.leads(bundle.record));

  const drawer = (
    <DocumentRecordDrawer
      type={WORK_ORDER_KEY}
      recordId={id}
      read={recordRead}
      width={DRAWER_WIDTH.invoice}
      bareTabs={atWork}
      propertyColumn={!viewing}
      {...(viewing
        ? {
            shortView: true,
            sideColumn: false,
            leftColumn: dtv.over((current: RecordPageContextValue) => (
              <WorkOrderViewLeft
                page={current}
                description={description}
                work={work}
                papers={papers}
              />
            )),
            // "In" stands in the head when the order has a print template (mock `xem-lenh`).
            headerPrintLabel: t('print.button'),
            quietWithoutStep: true,
            stateSteps: (current: RecordPageContextValue) => {
              const order = textOf(current.bundle.record.id);
              if (atWork) return [];
              if (
                !(WORKING_STATUSES as readonly string[]).includes(
                  textOf(current.bundle.record.status),
                )
              )
                return dtv.steps(current.bundle.record, []) ?? [];
              const steps = [
                ...(writes(TRANSFER_KEY) && needsMaterial(current.bundle.record)
                  ? [
                      {
                        key: 'issue',
                        label: t(
                          'manufacturingScreens.workOrder.overview.issue',
                        ),
                        icon: PackageMinus,
                        onSelect: () =>
                          void navigate(newPaperPath('transfer', order)),
                      },
                    ]
                  : []),
                ...(writes(ENTRY_KEY) && canReceive(current.bundle.record)
                  ? [
                      {
                        key: 'entry',
                        label: t('manufacturingScreens.workOrder.create.entry'),
                        icon: PackageCheck,
                        onSelect: () =>
                          isMultiRecord(current.bundle.record)
                            ? setReceiving(true)
                            : void navigate(newPaperPath('entry', order)),
                      },
                    ]
                  : []),
              ];
              const own = dtv.steps(current.bundle.record, steps);
              if (own) return own;
              const at =
                phone && mayRecord && isMultiRecord(current.bundle.record)
                  ? currentStep(current.bundle.record)
                  : undefined;
              // The last button is the bold one: "Ghi sản lượng" on a phone, else "Nhập thành phẩm" once there is something
              // to receive, else "Xuất nguyên liệu".
              return at
                ? [
                    ...steps,
                    {
                      key: 'report',
                      label: t('manufacturingScreens.multi.report'),
                      icon: SquarePen,
                      onSelect: () => setReporting(at),
                    },
                  ]
                : steps;
            },
          }
        : {})}
      saveInHeader={false}
      icon={Factory}
      tone='amber'
      list={{ label: t('manufacturingScreens.workOrder.title'), to: listTo }}
      recordHref={(other) =>
        `${WORK_ORDER_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={(current) => textOf(current.record.number)}
      badges={(current) => (
        <>
          <WorkOrderChip
            id={textOf(current.record.id)}
            status={
              (textOf(current.record.status) || 'draft') as DocumentStatus
            }
          />
          {dtv.badge}
        </>
      )}
      singleStatus={() => true}
      blocks={['quickActions', 'approval', 'assignments', 'owner']}
      comments
      // "Tạo ▾": the papers made from the order (docs/design/san-xuat-mau.md, Lệnh sản xuất). "Xuất nguyên liệu" stands beside it.
      {...(viewing
        ? {}
        : {
            secondaryActions: (page: RecordPageContextValue) => (
              <IssueButton
                page={page}
                // All is issued: nobody is waited for.
                work={
                  papers?.issue.lacking === 0 && work?.transfer
                    ? { ...work.transfer, holder: undefined }
                    : work?.transfer
                }
              />
            ),
          })}
      createItems={createItems}
      fieldLabel={(name) => {
        const field = description
          ? formFields(description).find((item) => item.name === name)
          : undefined;
        return field && !field.common
          ? t(field.title)
          : t(`documents.columns.${name}`, { defaultValue: name });
      }}
      tabs={
        viewing
          ? [
              {
                value: 'overview',
                label: t('manufacturingShort.view.progress'),
                content: (page) => {
                  pageRef.current = page;
                  return dtv.main(page, <WorkOrderViewMain page={page} />);
                },
              },
              {
                value: 'links',
                label: t('shortForms.view.papers'),
                count: bundle ? viewableCount(bundle) : undefined,
                content: (page) => <PapersTab bundle={page.bundle} />,
              },
            ]
          : [
              {
                value: 'overview',
                label: t('manufacturingScreens.workOrder.parts.overview'),
                // The first tab of an order that has started; a draft opens on its materials.
                hidden: ['draft', 'review', 'returned'].includes(
                  textOf(bundle?.record.status),
                ),
                content: (page) => <WorkOrderOverviewTab page={page} />,
              },
              {
                value: 'materials',
                label: multi
                  ? t('manufacturingScreens.multi.goods')
                  : t('manufacturingScreens.workOrder.parts.materials'),
                count: countOf(multi ? held?.products : held?.items),
                fields: [
                  ...(description
                    ? formFields(description).map((field) => field.name)
                    : []),
                  'lines.items',
                  'lines.products',
                ],
                content: (page) => {
                  pageRef.current = page;
                  return (
                    <WorkOrderTab
                      part='materials'
                      page={page}
                      gate={gate}
                      description={description}
                      edits={edits}
                      onEdit={setEdits}
                    />
                  );
                },
              },
              {
                value: 'operations',
                label: t('manufacturingScreens.workOrder.parts.operations'),
                count: countOf(held?.operations),
                // Operations are a tab only for an order that has them (mock "Không có công đoạn").
                hidden: !withOperations || multi,
                fields: ['lines.operations'],
                content: (page) => (
                  <WorkOrderTab
                    part='operations'
                    page={page}
                    gate={gate}
                    description={description}
                    edits={edits}
                    onEdit={setEdits}
                  />
                ),
              },
            ]
      }
      submitGate={gate}
      submitInBarOnPhone
      stateActionsLast
      fillActionsOnPhone
      frame={viewing ? 'record' : 'document'}
      dirtyCount={
        description && edits ? editedCells(edits.base, edits.draft) : 0
      }
      dirty={dirty}
      onSave={save}
      onDiscard={() => setEdits(undefined)}
      watch={[`documents/${WORK_ORDER_KEY}`]}
    />
  );
  return (
    <>
      <HeaderStepContext.Provider value={headerStep}>
        {drawer}
      </HeaderStepContext.Provider>
      {dtv.dialogs(bundle)}
      {reporting && bundle ? (
        <OutputSheet
          record={bundle.record}
          step={reporting}
          title={['operation', 'workstation']
            .map((catalog) =>
              textOf(
                bundle.refs?.catalogs?.[catalog]?.[
                  textOf(reporting.values[`${catalog}Id`])
                ]?.name,
              ),
            )
            .filter(Boolean)
            .join(', ')}
          onClose={() => {
            setReporting(undefined);
            announceDataChange({ scopes: [`documents/${WORK_ORDER_KEY}`] });
          }}
        />
      ) : null}
      {receiving && bundle ? (
        <ReceiveSheet
          record={bundle.record}
          onClose={() => setReceiving(false)}
          {...(writes(TRANSFER_KEY)
            ? {
                onIssue: () => {
                  setReceiving(false);
                  void navigate(
                    newPaperPath(
                      needsMaterial(bundle.record) ? 'transfer' : 'additional',
                      textOf(bundle.record.id),
                    ),
                  );
                },
              }
            : {})}
        />
      ) : null}
    </>
  );
}

/** A work order's drawer over its list. */
export function WorkOrderRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <WorkOrderRecord key={id} id={id} />;
}
