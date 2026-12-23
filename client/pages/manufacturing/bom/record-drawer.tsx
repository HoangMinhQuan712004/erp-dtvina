import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CirclePause,
  CirclePlay,
  ListTree,
  RefreshCw,
  Factory,
  Star,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Link, useParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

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
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useNoMoney } from '../price-group.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH } from '../work-order/model.js';
import { BomFields, type BomPart } from './fields.js';
import { BomViewLeft, BomViewMain } from './view.js';
import { BomWorkOrdersTab } from './work-orders-tab.js';
import { useBomWorkOrders } from './work-orders.js';
import { BOM_KEY, BOM_PATH, stageOf } from './model.js';
import { BomChip } from './status.js';

const EDITABLE = new Set(['draft', 'returned', 'review']);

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

/** The two counts of the "Dùng" block, from the work orders made on this BOM; nothing when the person may not see them. */
function useBomUsage(
  id: string,
  approved: boolean,
): { open: number; doneThisMonth: number } | undefined {
  const manufacturingOff = useFeatureOff('manufacturing');
  const canSee = useDocumentCan(WORK_ORDER_KEY, 'view').can;
  const data = useListData<{ data: { open: number; doneThisMonth: number } }>(
    `manufacturing/boms/${encodeURIComponent(id)}/usage`,
    {
      active: approved && canSee && !manufacturingOff,
      scopes: [`documents/${WORK_ORDER_KEY}`],
    },
  );
  return approved && canSee && !manufacturingOff ? data.data?.data : undefined;
}

function BomTab({
  part,
  page,
  gate,
  description,
  edits,
  onEdit,
}: {
  readonly part: BomPart;
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
}): ReactElement {
  const phone = useIsMobile();
  const step = useSubmitStep({
    type: BOM_KEY,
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
  const usage = useBomUsage(
    textOf(record.id),
    record.approvedAt ? true : false,
  );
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
    <div ref={rootRef} data-slot='bom-tab'>
      <BomFields
        description={description}
        draft={draft}
        onChange={editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix={`bom-${part}`}
        part={part}
        saved
        approval={
          record.approvedAt
            ? {
                at: textOf(record.approvedAt),
                by:
                  page.bundle.refs?.users?.[textOf(record.approvedById)] ?? '',
              }
            : undefined
        }
        usage={usage}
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

function BomRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${BOM_KEY}`,
  );
  const description = useVisibleDescription(BOM_KEY, described.data?.data);
  const accounting = !useNoMoney(description, 'rawMaterialCost');
  const listTo = `${BOM_PATH}${withoutRecordTab(search)}`;
  const canMake = useDocumentCan(WORK_ORDER_KEY, 'create').can;
  // Stopping, resuming, the default and the cost update all write the BOM.
  const canEdit = useDocumentCan('bom', 'update').can;
  const orders = useBomWorkOrders(id);
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const change = useSubmission();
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
    const path = recordPath(BOM_KEY, id);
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
    announceDataChange({ scopes: [`documents/${BOM_KEY}`] });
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
              title: t('manufacturingScreens.bom.saveFirstFailed'),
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

  /** ERPNext allow_on_submit: an approved BOM changes only its in-use and default flags. */
  const setFlags = async (
    values: Record<string, boolean | string>,
    done: string,
  ): Promise<void> => {
    const path = recordPath(BOM_KEY, id);
    try {
      const saved = await change.run(
        { path, body: { values } },
        (key, signal) =>
          api
            .request({
              path,
              method: 'PATCH',
              json: { values },
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
      );
      if (!saved) return;
      announceDataChange({ scopes: [`documents/${BOM_KEY}`] });
      toaster.show({ type: 'success', title: t(done) });
    } catch (error) {
      settleSubmission(change, error);
      toaster.show({
        type: 'error',
        title: t('manufacturingScreens.bom.changeFailed'),
      });
    }
  };

  const held = bundle?.record.lines as
    Record<string, readonly unknown[]> | undefined;
  const items = edits?.draft.lines.items ?? held?.items;
  const operations = edits?.draft.lines.operations ?? held?.operations;
  const countOf = (rows: unknown): number | undefined =>
    Array.isArray(rows) ? rows.length : undefined;
  const withOperations = edits
    ? edits.draft.values.withOperations === 'true'
    : bundle?.record.withOperations === true;
  // A project of short forms opens a BOM that can no longer be typed in on the screen that reads it.
  const short = useFeatureOff('fullEntry');
  const viewing =
    short &&
    bundle !== undefined &&
    !EDITABLE.has(textOf(bundle.record.status));
  const usage = useBomUsage(id, viewing && Boolean(bundle?.record.approvedAt));

  return (
    <DocumentRecordDrawer
      type={BOM_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      propertyColumn={!viewing}
      {...(viewing
        ? {
            shortView: true,
            sideColumn: false,
            leftColumn: (page: RecordPageContextValue) => (
              <BomViewLeft
                page={page}
                description={description}
                usage={usage}
              />
            ),
          }
        : {})}
      saveInHeader={false}
      icon={ListTree}
      tone='amber'
      list={{ label: t('manufacturingScreens.bom.title'), to: listTo }}
      recordHref={(other) =>
        `${BOM_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={(current) => textOf(current.record.number)}
      badges={(current) => (
        <>
          <BundleReport bundle={current} onBundle={setBundle} />
          <BomChip stage={stageOf(current.record)} />
          {current.record.isDefault === true &&
          stageOf(current.record) === 'active' ? (
            <StatusBadge size='sm' dot={false}>
              {t('manufacturingScreens.bom.default')}
            </StatusBadge>
          ) : null}
        </>
      )}
      singleStatus={() => true}
      blocks={[
        'quickActions',
        'approval',
        'assignments',
        'owner',
      ]}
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
          value: 'materials',
          label: viewing
            ? t('manufacturingShort.view.bomTab')
            : t('manufacturingScreens.bom.parts.materials'),
          count: viewing ? undefined : countOf(items),
          fields: [
            ...(description
              ? formFields(description).map((field) => field.name)
              : []),
            'lines.items',
          ],
          content: (page) => {
            pageRef.current = page;
            if (viewing)
              return <BomViewMain page={page} description={description} />;
            return (
              <BomTab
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
          label: t('manufacturingScreens.bom.parts.operations'),
          count: countOf(operations),
          // Operations are a tab only for a BOM that has them (mock "Không có công đoạn").
          // The screen that reads it draws them under the materials.
          hidden: !withOperations || viewing,
          fields: ['lines.operations'],
          content: (page) => (
            <BomTab
              part='operations'
              page={page}
              gate={gate}
              description={description}
              edits={edits}
              onEdit={setEdits}
            />
          ),
        },
        {
          value: 'workOrders',
          label: t('manufacturingScreens.bom.parts.workOrders'),
          // Only for who may see work orders, and with Sản xuất on; a draft BOM has none to list.
          count: orders.allowed ? orders.rows.length : undefined,
          hidden: !orders.allowed,
          fields: [],
          content: () => <BomWorkOrdersTab rows={orders.rows} />,
        },
      ]}
      stateActions={(page) => {
        const record = page.bundle.record;
        // ERPNext "Create ▸ Work Order" (bom.js): only a BOM that is approved and in use makes an order.
        if (
          !canMake ||
          textOf(record.status) !== 'approved' ||
          record.isActive === false
        )
          return null;
        return (
          <Button
            size='sm'
            className='pointer-coarse:h-11'
            nativeButton={false}
            render={
              <Link
                to={{
                  pathname: `${WORK_ORDER_PATH}/new`,
                  search: `?bomId=${encodeURIComponent(id)}&itemId=${encodeURIComponent(textOf(record.itemId))}&qty=${encodeURIComponent(textOf(record.quantity))}`,
                }}
              />
            }
          >
            <Factory data-icon='inline-start' />
            {t('manufacturingScreens.bom.makeOrder')}
          </Button>
        );
      }}
      menuItems={({ record }) => {
        if (!canEdit || textOf(record.status) !== 'approved') return [];
        const active = record.isActive !== false;
        return [
          // ERPNext "Update Cost" (bom.js:369-376): only where there is a cost to renew.
          ...(accounting
            ? [
                {
                  key: 'updateCost',
                  label: t('manufacturingScreens.bom.updateCost'),
                  icon: RefreshCw,
                  onSelect: () =>
                    void setFlags(
                      { costUpdatedAt: new Date().toISOString() },
                      'manufacturingScreens.bom.costUpdated',
                    ),
                },
              ]
            : []),
          active
            ? {
                key: 'stop',
                label: t('manufacturingScreens.bom.stop'),
                icon: CirclePause,
                onSelect: () =>
                  void setFlags(
                    { isActive: false },
                    'manufacturingScreens.bom.stopped',
                  ),
              }
            : {
                key: 'resume',
                label: t('manufacturingScreens.bom.resume'),
                icon: CirclePlay,
                onSelect: () =>
                  void setFlags(
                    { isActive: true },
                    'manufacturingScreens.bom.resumed',
                  ),
              },
          ...(active && record.isDefault !== true
            ? [
                {
                  key: 'default',
                  label: t('manufacturingScreens.bom.makeDefault'),
                  icon: Star,
                  onSelect: () =>
                    void setFlags(
                      { isDefault: true },
                      'manufacturingScreens.bom.madeDefault',
                    ),
                },
              ]
            : []),
        ];
      }}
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
      watch={[`documents/${BOM_KEY}`]}
    />
  );
}

/** A BOM's drawer over its list. */
export function BomRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <BomRecord key={id} id={id} />;
}
