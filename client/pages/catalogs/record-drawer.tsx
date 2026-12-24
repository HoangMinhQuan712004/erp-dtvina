import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CircleOff,
  Hourglass,
  Pencil,
  RotateCcw,
  UsersRound,
  Banknote,
  ClipboardList,
  FileText,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { flushSync } from 'react-dom';
import { Navigate, useNavigate, useParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DocBar } from '#components/document-form';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { ConfirmDialog } from '#components/overlay';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  isEditable,
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { hidesCode } from '#hooks/use-erp-settings';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { cn } from 'cn';

import { useRoutePaths } from '../accounting/home/use-route-paths.js';

import { subjectOf, useCatalogActions } from './actions.js';
import { canDisableCatalog, type CatalogConfig } from './config.js';
import { focusFirstInvalid, invalidForm, useFormProblems } from './errors.js';
import { CatalogFields } from './fields.js';
import {
  GROUP_MEMBERS,
  isMemberGroup,
  useGroupMembers,
} from './group-members.js';
import { GroupMembers } from './group-view.js';
import { ItemShortForm } from './item-short.js';
import { ItemRecord } from './item-view/index.js';
import { changedCount, errorsAfter, type Edits } from './edit-state.js';
import { CustomerDeclared } from './customer-declared.js';
import { CustomerShortForm } from './customer-short.js';
import { SupplierShortForm } from './supplier-short.js';
import { useFeatureOff } from '#lib/features';
import { useDocumentCan } from '../../routing/document-view-access.js';
import { useCustomerTabCounts } from './customer-history-counts.js';
import { CustomerGoodsTab, CustomerPapersTab } from './customer-history.js';
import { CustomerOverview, CustomerViewLeft } from './customer-overview.js';
import {
  SupplierShortOverview,
  SupplierViewLeft,
} from '../purchasing/supplier/supplier-overview.js';
import { ItemPhoto } from '#components/item-photo';
import { readingOrder } from './field-layout.js';
import {
  changesOf,
  draftOf,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from './form-model.js';
import { RecordPeopleGroup } from '#components/record-page/record-people';
import { LocationAssets } from '../accounting/assets/location-view.js';
import { LotViewLeft, LotViewMain } from '../stock/lot-view.js';
import {
  WarehouseViewLeft,
  WarehouseViewStock,
} from '../stock/warehouse-view.js';
import './short-rows.css';
import { FoldRows } from './fold-rows.js';
import { useCatalogLinks } from './links.js';
import { STATE_TONES, stateOf } from './list-model.js';
import { catalogModule, type CatalogPlace } from './modules.js';
import { SmallDialog } from './small-dialog.js';
import { DocCurrencyProvider } from '../../hooks/doc-currency.js';
import { shopShortConfig } from '../manufacturing/short/shop-config.js';
import { CATALOG_PARTS, type CatalogHead } from './parts.js';
import { useVisibleDescription } from '#lib/visible-type';
import { useCatalogConfig, visibleCatalogConfig } from './visible-config.js';

const noSummary = () => [];
const noHead = (): CatalogHead => ({});
const noSideFields = (): readonly string[] => [];

/** The first box the cursor goes to when a record opens for editing: the name, never a code that cannot change. */
function firstBox(config: CatalogConfig): string | undefined {
  return config.form
    .flatMap((group) => readingOrder(group.rows.flat()))
    .find((name) => name !== 'code' && !config.lockedOnEdit?.includes(name));
}

function InfoTab({
  page,
  place,
  config,
  description,
  edits,
  onEdit,
  editing,
  live,
  sideHolds,
  onStartEdit,
  onLeaveEdit,
  only,
}: {
  /** The tab shows only these line tables (`CatalogConfig.lineTabs`), with no fields, picture or people. */
  readonly only?: readonly string[];
  readonly page: RecordPageContextValue;
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits) => void;
  /** The tab shows the form (true) or the record read (false, how a drawer opens). */
  readonly editing: boolean;
  /** The form is always open for the person who may edit (`CatalogParts.liveEdit`): the save bar shows only once something changed. */
  readonly live?: boolean;
  /** The side column is drawn and holds numbers: "Người" stands in it from 48rem. */
  readonly sideHolds: boolean;
  readonly onStartEdit: () => void;
  /** Back to reading; `discard` drops what was typed. */
  readonly onLeaveEdit: (discard: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  // A project of short forms edits an item in the same two columns it was added in.
  const shortEntry = useFeatureOff('fullEntry');
  const shortItem = shortEntry && config.key === 'item';
  const PartyForm = !shortEntry
    ? undefined
    : config.key === 'customer'
      ? CustomerShortForm
      : config.key === 'supplier'
        ? SupplierShortForm
        : undefined;
  const rootRef = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const errors = page.errors;
  const seenRef = useRef(errors);
  // The errors an edit rewrote (moved with their lines) are not a save's: they must not move the person.
  const rewrittenRef = useRef<typeof errors>(undefined);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const fields = Object.keys(errors);
    // An error dropped while the person types must not move them to the next one.
    const dropped =
      fields.length < Object.keys(before).length &&
      fields.every((field) => before[field] === errors[field]);
    if (fields.length && !dropped && errors !== rewrittenRef.current)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  if (!description) return <Skeleton className='h-40 w-full' />;
  const record = page.bundle.record;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  // What is typed stays over a record read again; an untouched or saved form follows the record.
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft) => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    const still = errorsAfter(page.errors, description, config, draft, next);
    if (still) {
      rewrittenRef.current = still;
      page.replaceErrors(still);
    }
  };
  const changed = changedCount(description, kept);
  const leave = () => (changed ? setAsking(true) : onLeaveEdit(true));
  const Lead = CATALOG_PARTS[config.key]?.Lead;
  const Preview = CATALOG_PARTS[config.key]?.Preview;
  const Extra = CATALOG_PARTS[config.key]?.Extra;
  const canEdit = page.editable;
  return (
    <div
      ref={rootRef}
      data-slot='catalog-record'
      data-mode={editing ? 'edit' : 'view'}
      // The root is as tall as the pane, so the bar under it (`mt-auto`) stands at the pane's foot even when the record is
      // short (wave 6a: it floated mid-screen), the way the invoice's bar does.
      className='flex min-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-2.5rem)] flex-col gap-5 @container/doc @xl/record:min-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-3.5rem)]'
      onKeyDownCapture={
        editing && (!live || changed)
          ? (event) => {
              // Esc steps back to reading (asking first when something was typed) instead of closing the drawer. A list
              // that is open takes the key for itself first, and so does a dialog above this one.
              if (event.key !== 'Escape') return;
              if (
                (event.target instanceof HTMLElement &&
                  event.target.closest('[aria-expanded="true"]')) ||
                document.querySelector('[role="listbox"],[role="menu"]') ||
                document.querySelectorAll(
                  '[role="dialog"],[role="alertdialog"]',
                ).length > 1
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              leave();
            }
          : undefined
      }
    >
      {Lead && !only && !(shortItem && editing && canEdit) ? (
        <Lead
          recordId={String(record.id)}
          name={textOf(record.name)}
          record={record}
          editable={canEdit}
        />
      ) : null}
      {only
        ? only.map((line) => {
            const Top = CATALOG_PARTS[config.key]?.LineTabTop?.[line];
            return Top ? <Top key={line} problems={page.errors} /> : null;
          })
        : null}
      {PartyForm && editing && canEdit && config.key === 'customer' ? (
        <CustomerDeclared
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={edit}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          mode='edit'
          idPrefix={`catalog-${place.key}`}
          recordId={String(record.id)}
        />
      ) : PartyForm && editing && canEdit ? (
        <PartyForm
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={edit}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          mode='edit'
          idPrefix={`catalog-${place.key}`}
          recordId={String(record.id)}
        />
      ) : shortItem && editing && canEdit ? (
        <ItemShortForm
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={edit}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          mode='edit'
          idPrefix={`catalog-${place.key}`}
          recordId={String(record.id)}
          photo={
            <ItemPhoto
              key={String(record.id)}
              itemId={String(record.id)}
              imageFileId={textOf(record.imageFileId) || null}
            />
          }
          barcodes={
            only?.includes('barcodes')
              ? 'only'
              : config.lineTabs?.barcodes
                ? 'none'
                : undefined
          }
        />
      ) : (
        <CatalogFields
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={editing && canEdit ? edit : undefined}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          mode='edit'
          idPrefix={`catalog-${place.key}`}
          recordId={String(record.id)}
          autoFocus={editing && !live && !only ? firstBox(config) : undefined}
          linesOnly={only}
          linesExcept={only ? undefined : Object.keys(config.lineTabs ?? {})}
        />
      )}
      {only
        ? only.map((line) => {
            const Note = CATALOG_PARTS[config.key]?.LineTabNote?.[line];
            return Note ? (
              <Note
                key={line}
                draft={draft}
                refs={page.bundle.refs?.catalogs}
              />
            ) : null;
          })
        : null}
      {Preview && !only ? <Preview draft={draft} /> : null}
      {Extra && !only ? (
        <Extra recordId={String(record.id)} editable={canEdit} />
      ) : null}
      {/* A page with no side column ends in "Người" (rule 27), above the bar. */}
      {/* With a side column, "Người" stands in it from 48rem and closes the body under that. */}
      {only ? null : (
        <div
          data-slot='catalog-people'
          className={cn(
            'border-t empty:hidden',
            sideHolds && '@min-[48rem]/record:hidden',
          )}
        >
          <RecordPeopleGroup assignments={config.drawer !== 'simple'} />
        </div>
      )}
      {editing && canEdit && live && !changed ? null : editing && canEdit ? (
        <DocBar
          className='mt-auto -mx-4 -mb-4 @xl/record:-mx-6 @xl/record:-mb-6'
          edited={changed}
          errors={Object.keys(page.errors).length}
          onNextError={() => focusFirstInvalid(rootRef.current)}
          onDiscard={leave}
          primary={{
            label: t('recordPage.save'),
            shortcut: 'Ctrl S',
            onSelect: () => void page.save(),
          }}
          busy={page.saving}
          // The record page binds Ctrl S itself.
          shortcuts={false}
          summary={
            <span className='text-muted-foreground'>
              {t('catalogForm.requiredNote')}
            </span>
          }
        />
      ) : canEdit ? (
        // Narrow, the way to edit sits at the foot of the sheet where the thumb is; the head has it from 36rem.
        <div
          data-slot='catalog-edit-bar'
          className={cn(
            'sticky bottom-0 z-10 mt-auto -mx-4 -mb-4 flex min-h-16 items-center justify-end border-t bg-card px-4 py-2',
            // The head draws "Sửa" from 42rem (`narrowHead`): under that the foot does.
            '@min-[42rem]/record:hidden',
          )}
        >
          <Button type='button' className='h-11 w-full' onClick={onStartEdit}>
            <Pencil aria-hidden />
            {t('catalogForm.view.edit')}
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('catalogForm.edit.discardTitle', { count: changed })}
        confirmLabel={t('catalogForm.edit.discard')}
        cancelLabel={t('catalogForm.edit.stay')}
        onConfirm={() => {
          setAsking(false);
          onLeaveEdit(true);
        }}
      />
    </div>
  );
}

function CatalogRecord({
  place,
  config,
  id,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const search = usePageSearch();
  const hideCode = hidesCode(config);
  const type = config.key;
  // A project of short forms attaches nothing to what it declares (chủ dự án 2026-12-22); documents keep their files.
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = useVisibleDescription(type, described.data?.data);
  const links = useCatalogLinks(place.module);
  const listPath = links.listPath(type) ?? `/${place.module}${place.path}`;
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  // A drawer opens as the record read; "Sửa" (or `E`) turns the same drawer into its form and a save turns it back.
  const [editing, setEditing] = useState(false);
  // A deleted record is not read again while its drawer closes: that read could only answer "not found".
  const [deleted, setDeleted] = useState(false);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const actions = useCatalogActions(place, {
    onDeleted: async () => {
      // What was typed goes with the record: leaving asks nothing.
      // The leave question reads `dirty` as rendered, so it is cleared on screen before the drawer closes.
      flushSync(() => {
        setEdits(undefined);
        setDeleted(true);
      });
      await navigate(listTo, { replace: true });
    },
  });

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(description, edits.draft, (field) => t(field.title), config),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(type, id);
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
    // The saved values stay on screen until the record is read again.
    setEdits({ ...edits, base: edits.draft });
    setEditing(false);
    announceDataChange({ scopes: [`documents/${type}`] });
  }, [api, config, description, edits, id, problems, submission, t, type]);

  // A customer's or supplier's ledger and ageing, filtered to that party (docs/design/accounting-ui.md 8.4): the entries
  // show only to someone who may open the report, and the same address is what the report's own filters write.
  const reportPaths = useRoutePaths([
    'accountingPartyLedger',
    'accountingAgingReceivable',
    'accountingAgingPayable',
    'salesPartyLedger',
    'salesAgingReceivable',
  ]);
  const partyKind =
    type === 'customer' ? 'customer' : type === 'supplier' ? 'supplier' : null;
  const partyReports = partyKind
    ? [
        {
          key: 'partyLedger',
          label: t('accountingReports.partyLedger.link'),
          icon: UsersRound,
          to:
            reportPaths.get('accountingPartyLedger') ??
            (partyKind === 'customer'
              ? reportPaths.get('salesPartyLedger')
              : undefined),
          query: { partyType: partyKind } as Record<string, string>,
        },
        {
          key: 'aging',
          label: t(
            partyKind === 'customer'
              ? 'accountingReports.agingReceivable.title'
              : 'accountingReports.agingPayable.title',
          ),
          icon: Hourglass,
          to:
            reportPaths.get(
              partyKind === 'customer'
                ? 'accountingAgingReceivable'
                : 'accountingAgingPayable',
            ) ??
            (partyKind === 'customer'
              ? reportPaths.get('salesAgingReceivable')
              : undefined),
          query: {} as Record<string, string>,
        },
      ].flatMap((item) => (item.to ? [{ ...item, to: item.to }] : []))
    : [];

  // A customer of a project of short forms opens on what they owe, with the next things to do in the head.
  // A supplier of one opens the same way, on what is owed to them and what is still to arrive.
  const shortEdition = useFeatureOff('fullEntry');
  const supplierHome = shortEdition && type === 'supplier';
  const partyHome = shortEdition && (type === 'customer' || supplierHome);
  const customerCounts = useCustomerTabCounts(
    id,
    partyHome && type === 'customer',
  );
  // A warehouse of one opens on what it holds (mau xem-kho).
  /** The warehouse a warehouse stands in, by name. */
  const parentOf = (page: RecordPageContextValue): string =>
    textOf(
      page.bundle.refs?.catalogs?.warehouse?.[
        textOf(page.bundle.record.parentWarehouse)
      ]?.name,
    );
  const warehouseHome = shortEdition && type === 'warehouse';
  // A lot opens on where it is and what moved it (xem-lo), a place on what stands there (xem-vi-tri).
  const lotHome = shortEdition && type === 'batch';
  const placeHome = shortEdition && type === 'location';
  // A group of items, customers or suppliers opens on what it holds (mau xem-nhom), its own three answers at the left.
  const groupHome = shortEdition && isMemberGroup(type) ? type : undefined;
  const members = useGroupMembers(type, id, Boolean(groupHome));
  const stockHome = warehouseHome || lotHome || placeHome || Boolean(groupHome);
  // A station (`xem-tram`): what it is at the left, edited where it stands; the work at it beside.
  const stationHome =
    shortEdition && (type === 'workstation' || type === 'operation');
  // "Sửa" of a warehouse, a unit or a lot of a short project is the box it was added in, filled in (mau-kho-dvt-lo).
  // (A unit keeps its box; a warehouse and a lot are edited where they stand, at the left, as xem-kho and xem-lo draw.)
  const boxEdit = shortEdition && type === 'uom';
  const canBuy = useDocumentCan('purchaseOrder', 'create').can;
  const quotingOff = useFeatureOff('salesQuotes');
  const sellingOff = useFeatureOff('salesOrdering');
  const canQuote = useDocumentCan('quotation', 'create').can && !quotingOff;
  const canOrder = useDocumentCan('salesOrder', 'create').can && !sellingOff;
  const canCollect = useDocumentCan('paymentEntry', 'create').can;
  const useSummary = CATALOG_PARTS[type]?.useSummary ?? noSummary;
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const useSideFields = CATALOG_PARTS[type]?.useSideFields ?? noSideFields;
  const sideFields = useSideFields(bundle);
  const formConfig = sideFields.length
    ? visibleCatalogConfig(
        config,
        {
          field: (name) => sideFields.includes(name),
          table: () => false,
          line: () => false,
        },
        false,
      )
    : config;
  const summary = useSummary(bundle, place);
  const head = (CATALOG_PARTS[type]?.useHead ?? noHead)(bundle);
  // The record's own answer to "may this person change it", read from the bundle the page holds.
  const mayEdit = bundle ? isEditable(bundle) : false;
  // A live-edit catalog (item, warehouse) has no "Sửa": the form is open for whoever may edit a record still in use.
  const live =
    !boxEdit &&
    (lotHome ||
      placeHome ||
      // A customer of a short project is corrected where it is read (mock xem-khac): no "Sửa" first.
      (partyHome && type === 'customer') ||
      Boolean(groupHome) ||
      Boolean(CATALOG_PARTS[type]?.liveEdit) ||
      // An operation of a short project is edited where it stands, like its station.
      (shortEdition && type === 'operation'));
  const formOpen =
    editing || (live && mayEdit && bundle?.record.active !== false);
  // `E` opens the form while the record is read, unless the cursor is in a box or a dialog is open.
  useEffect(() => {
    if (editing || !mayEdit || live) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== 'e' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest(
          'input,textarea,select,[contenteditable="true"],[role="menu"],[role="listbox"]',
        )
      )
        return;
      // The drawer is one dialog; another one open over it (Xoá, a picker's sheet) keeps its own keys.
      if (
        document.querySelectorAll('[role="dialog"],[role="alertdialog"]')
          .length > 1
      )
        return;
      event.preventDefault();
      setEditing(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, mayEdit, live]);

  // "Ngừng dùng", or "Tạm khoá" for a customer on hold; a record in use and free of holds shows nothing.
  const stateBadge = (page: RecordPageBundle) => {
    const state = stateOf(page.record);
    return state === 'active' ? null : (
      <StatusBadge tone={STATE_TONES[state]} size='sm'>
        {t(`catalogs.state.${state}`)}
      </StatusBadge>
    );
  };

  const closeBox = (): void => setEditing(false);
  // A record's own boxes in its left column, edited where they stand (a station, a warehouse, a lot).
  const boxes = (
    page: RecordPageContextValue,
    shown: CatalogConfig,
    titles?: Readonly<Record<string, string>>,
    /** The fields alone: the line tables of the type are not drawn here. */
    bare?: boolean,
  ) => (
    // The form is a size container: it needs a width of its own in a column that shrinks to its content.
    <div className='w-full justify-self-stretch self-stretch [&_[data-slot=catalog-record]]:min-h-0!'>
      <InfoTab
        page={page}
        place={place}
        config={shown}
        description={
          titles && description
            ? {
                ...description,
                ...(bare ? { lines: [] } : {}),
                fields: description.fields.map((field) =>
                  titles[field.name]
                    ? { ...field, title: titles[field.name] }
                    : field,
                ),
              }
            : description
        }
        edits={edits}
        onEdit={setEdits}
        editing={formOpen}
        live={live}
        sideHolds
        onStartEdit={() => setEditing(true)}
        onLeaveEdit={(discard) => {
          if (discard) setEdits(undefined);
          setEditing(false);
        }}
      />
    </div>
  );
  // A lot's two dates are all there is to change on it; the rest of it is said above them.
  const lotBoxes = lotHome
    ? visibleCatalogConfig(
        formConfig,
        {
          field: (name) =>
            name !== 'manufacturingDate' && name !== 'expiryDate',
          table: () => false,
          line: () => false,
        },
        false,
      )
    : formConfig;
  const parentField = config.tree?.parent ?? '';
  const groupBoxes = groupHome
    ? visibleCatalogConfig(
        formConfig,
        {
          field: (name) =>
            name !== 'name' && name !== parentField && name !== 'isGroup',
          table: () => false,
          line: () => false,
        },
        false,
      )
    : formConfig;
  return (
    <>
      {boxEdit && editing && mayEdit && bundle && description ? (
        <SmallDialog
          config={config}
          tone={catalogModule(place.module).tone}
          description={description}
          record={bundle.record}
          onClose={closeBox}
        />
      ) : null}
      <DocumentRecordDrawer
        type={type}
        recordId={id}
        width={
          partyHome || stockHome
            ? DRAWER_WIDTH.shortLines
            : CATALOG_PARTS[type]?.wide
              ? DRAWER_WIDTH.invoice
              : config.drawer === 'simple'
                ? DRAWER_WIDTH.catalogSimple
                : DRAWER_WIDTH.record
        }
        icon={config.icon}
        list={{ label: t(`catalogs.${type}.title`), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) =>
          config.recordTitle
            ? t(config.recordTitle, {
                ...Object.fromEntries(
                  Object.entries(record).map(([name, value]) => [
                    name,
                    typeof value === 'string' || typeof value === 'number'
                      ? String(value)
                      : '',
                  ]),
                ),
                // The stored day is `YYYY-MM-DD`: a person reads it as the day of the language.
                date: dayText(textOf(record.date)),
              })
            : textOf(record.name)
        }
        purpose={() =>
          supplierHome || warehouseHome || groupHome ? null : head.purpose
        }
        // The code is not a box (it never changes): it is the small line above the name.
        code={({ record }) =>
          hideCode || groupHome ? null : textOf(record.code)
        }
        // The head is drawn on every tab, so the summary also reads when the drawer opens on "Nhật ký".
        // K57a: an item template is called so above its name (mock bien-the.html), a variant keeps "Mặt hàng".
        typeLabel={
          lotHome
            ? () => 'stockShort.view.lotKind'
            : config.key === 'item'
              ? (current) =>
                  current.record.hasVariants === true
                    ? 'k57.variants.templateKind'
                    : undefined
              : undefined
        }
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            {stateBadge(current)}
            {current.record.active === false ? null : head.badge}
            {(lotHome ||
              supplierHome ||
              // A station says it is in use beside its name (mock xem-tram).
              (stationHome && config.key === 'workstation') ||
              (shortEdition && config.key === 'customer')) &&
            current.record.active !== false ? (
              <StatusBadge tone='success' size='sm'>
                {t('stockUi.item.inUse')}
              </StatusBadge>
            ) : null}
          </>
        )}
        // A catalog shows who is responsible, except the accounting set-up ones (`noOwner`, owner 2026-11-28); only the
        // larger ones also take files (docs/design/catalogs.md, "Đợt 2").
        blocks={[
          // Assign To: Frappe's sidebar has it on every form; a catalog's assignee must already be able to view the record.
          ...(config.drawer === 'simple' ? [] : (['assignments'] as const)),
          ...(config.noOwner || stationHome ? [] : (['owner'] as const)),
          // Files and comments are tabs of every record screen (rule 25), the simple catalogs included.
        ]}
        comments
        // Only a catalog with numbers of its own has a side column; otherwise one column and "Người" closes the body.
        sideColumn={!partyHome && !stockHome && summary.length > 0}
        summary={() => summary}
        // Editing, the boxes are what the summary would say; it is not read twice on a phone (R4-4).
        summaryFold={!editing}
        fieldLabel={(name) => {
          const field = description
            ? formFields(description).find((item) => item.name === name)
            : undefined;
          return field && !field.common
            ? t(field.title)
            : t(`documents.columns.${name}`, { defaultValue: name });
        }}
        {...(warehouseHome
          ? {
              shortView: true,
              leftColumn: (page: RecordPageContextValue) => (
                <>
                  <WarehouseViewLeft page={page} />
                  <FoldRows
                    summary={[
                      parentOf(page)
                        ? t('stockShort.view.under', { name: parentOf(page) })
                        : '',
                      textOf(page.bundle.record.addressLine1),
                    ]}
                  >
                    {boxes(page, formConfig, {
                      parentWarehouse: 'stockShort.view.parent',
                      isGroup: 'stockShort.view.hasChildren',
                      addressLine1: 'stockShort.view.address',
                    })}
                  </FoldRows>
                </>
              ),
              stateSteps: () => [
                {
                  key: 'ledger',
                  quiet: true,
                  label: t('stockShort.view.ledger'),
                  icon: FileText,
                  onSelect: () =>
                    void navigate(
                      `/stock/ledger?warehouse=${encodeURIComponent(id)}`,
                    ),
                },
              ],
            }
          : {})}
        {...(stationHome
          ? {
              shortView: true,
              // Rows of label and value, edited where they stand (mock `xem-tram`).
              leftColumn: (page: RecordPageContextValue) => (
                <DocCurrencyProvider currency='đ'>
                  <div className='catalog-rows catalog-rows-shop'>
                    {boxes(page, shopShortConfig(formConfig))}
                  </div>
                </DocCurrencyProvider>
              ),
            }
          : {})}
        {...(lotHome
          ? {
              shortView: true,
              leftColumn: (page: RecordPageContextValue) => (
                <>
                  <LotViewLeft page={page} />
                  {/* The two dates as rows of label and value (mock `xem-lo`). */}
                  <FoldRows
                    summary={(
                      [
                        [
                          'madeOn',
                          textOf(page.bundle.record.manufacturingDate),
                        ],
                        ['expiresOn', textOf(page.bundle.record.expiryDate)],
                      ] as const
                    ).map(([key, value], at) => {
                      if (!value) return '';
                      const words = t(`stockShort.view.${key}`, {
                        date: dayText(value),
                      });
                      return at
                        ? words
                        : words.charAt(0).toLocaleUpperCase() + words.slice(1);
                    })}
                  >
                    {boxes(page, lotBoxes)}
                  </FoldRows>
                </>
              ),
            }
          : {})}
        {...(groupHome
          ? {
              shortView: true,
              leftColumn: (page: RecordPageContextValue) => (
                // The three answers as rows of label and value, the person responsible under them (mock `xem-nhom`).
                <div className='catalog-rows'>
                  {boxes(
                    page,
                    groupBoxes,
                    {
                      name: 'groupView.name',
                      [parentField]: 'groupView.parent',
                      isGroup: 'groupView.hasChildren',
                    },
                    true,
                  )}
                  <p className='grid min-h-12 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 border-t text-14'>
                    <span className='text-muted-foreground'>
                      {t('groupView.owner')}
                    </span>
                    {textOf(
                      page.bundle.refs?.users?.[
                        textOf(page.bundle.record.ownerId)
                      ],
                    ) ? (
                      <b>
                        {textOf(
                          page.bundle.refs?.users?.[
                            textOf(page.bundle.record.ownerId)
                          ],
                        )}
                      </b>
                    ) : (
                      <span className='text-muted-foreground'>
                        {t('stockShort.view.nobody')}
                      </span>
                    )}
                  </p>
                </div>
              ),
            }
          : {})}
        {...(placeHome
          ? {
              shortView: true,
              leftColumn: (page: RecordPageContextValue) => (
                // Edited where it stands (mock `xem-vi-tri`).
                <div className='catalog-rows'>
                  {boxes(
                    page,
                    formConfig,
                    {
                      name: 'stockShort.view.placeName',
                      parentLocation: 'groupForm.location.parent',
                      isGroup: 'stockShort.view.hasSubPlaces',
                    },
                    true,
                  )}
                </div>
              ),
            }
          : {})}
        {...(partyHome
          ? {
              stateSteps: (page: RecordPageContextValue) => {
                if (page.bundle.record.active === false) return [];
                const to = (path: string) => () =>
                  void navigate(`${path}?${type}=${encodeURIComponent(id)}`);
                if (supplierHome)
                  return [
                    ...(canBuy
                      ? [
                          {
                            key: 'order',
                            label: t('shortForms.purchaseView.makeOrder'),
                            icon: ClipboardList,
                            onSelect: to('/purchasing/purchase-orders/new'),
                          },
                        ]
                      : []),
                    ...(canCollect
                      ? [
                          {
                            key: 'pay',
                            label: t('shortForms.purchaseView.pay'),
                            icon: Banknote,
                            onSelect: to('/purchasing/payments/new'),
                          },
                        ]
                      : []),
                  ];
                return [
                  ...(canQuote
                    ? [
                        {
                          key: 'quote',
                          label: t('shortForms.view.makeQuote'),
                          icon: FileText,
                          onSelect: to('/sales/quotations/new'),
                        },
                      ]
                    : []),
                  ...(canOrder
                    ? [
                        {
                          key: 'order',
                          label: t('shortForms.view.makeOrder'),
                          icon: ClipboardList,
                          onSelect: to('/sales/orders/new'),
                        },
                      ]
                    : []),
                  ...(canCollect
                    ? [
                        {
                          key: 'collect',
                          label: t('shortForms.view.collect'),
                          icon: Banknote,
                          onSelect: to('/sales/receipts/new'),
                        },
                      ]
                    : []),
                ];
              },
              fillActionsOnPhone: true,
              shortView: true,
              leftColumn: (page: RecordPageContextValue) =>
                supplierHome ? (
                  <SupplierViewLeft
                    supplierId={id}
                    record={page.bundle.record}
                    group={textOf(
                      page.bundle.refs?.catalogs?.supplierGroup?.[
                        textOf(page.bundle.record.supplierGroup)
                      ]?.name,
                    )}
                    owner={textOf(
                      page.bundle.refs?.users?.[
                        textOf(page.bundle.record.ownerId)
                      ],
                    )}
                  />
                ) : (
                  <CustomerViewLeft
                    customerId={id}
                    name={textOf(page.bundle.record.name)}
                    record={page.bundle.record}
                    group={textOf(
                      page.bundle.refs?.catalogs?.customerGroup?.[
                        textOf(page.bundle.record.customerGroup)
                      ]?.name,
                    )}
                    owner={textOf(
                      page.bundle.refs?.users?.[
                        textOf(page.bundle.record.ownerId)
                      ],
                    )}
                  />
                ),
            }
          : {})}
        tabs={firstTabFirst(
          [
            ...(partyHome
              ? [
                  {
                    value: 'overview',
                    label: t('shortForms.view.overview'),
                    content: () =>
                      supplierHome ? (
                        <SupplierShortOverview supplierId={id} />
                      ) : (
                        <CustomerOverview customerId={id} />
                      ),
                  },
                ]
              : []),
            ...(lotHome
              ? [
                  {
                    value: 'overview',
                    label: t('shortForms.view.overview'),
                    content: (page: RecordPageContextValue) => (
                      <LotViewMain page={page} />
                    ),
                  },
                ]
              : []),
            ...(groupHome
              ? [
                  {
                    value: 'members',
                    label: t(`groupView.tab.${GROUP_MEMBERS[groupHome]}`),
                    count: members.found?.total ?? members.found?.items.length,
                    content: () => (
                      <GroupMembers place={place} type={groupHome} id={id} />
                    ),
                  },
                ]
              : []),
            ...(placeHome
              ? [
                  {
                    value: 'assets',
                    label: t('stockShort.view.assetsHere'),
                    content: () => <LocationAssets id={id} />,
                  },
                ]
              : []),
            {
              // A station's fields stand in its left column.
              hidden:
                stationHome ||
                warehouseHome ||
                lotHome ||
                placeHome ||
                Boolean(groupHome),
              value: 'info',
              label:
                partyHome || lotHome || placeHome
                  ? t('shortForms.view.declared')
                  : config.mainLines
                    ? t(config.mainLines.tab)
                    : t('catalogs.common.infoTab'),
              count: config.mainLines
                ? (edits?.draft.lines[config.mainLines.line]?.length ??
                  (description
                    ? draftOf(description, bundle?.record ?? {}).lines[
                        config.mainLines.line
                      ]?.length
                    : undefined))
                : undefined,
              fields: [
                ...(description
                  ? formFields(description).map((field) => field.name)
                  : []),
                ...(config.lineTabs && description
                  ? description.lines
                      .filter((line) => !config.lineTabs?.[line.key])
                      .map((line) => `lines.${line.key}`)
                  : ['lines']),
              ],
              content: (page) => (
                <InfoTab
                  page={page}
                  place={place}
                  config={formConfig}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  editing={boxEdit ? false : formOpen}
                  live={live}
                  sideHolds={summary.length > 0}
                  onStartEdit={() => setEditing(true)}
                  onLeaveEdit={(discard) => {
                    if (discard) setEdits(undefined);
                    setEditing(false);
                  }}
                />
              ),
            },
            ...(partyHome && type === 'customer'
              ? [
                  {
                    value: 'goods',
                    label: t('shortForms.view.goods'),
                    count: customerCounts.goods,
                    content: () => <CustomerGoodsTab customerId={id} />,
                  },
                  {
                    value: 'papers',
                    label: t('shortForms.view.papers'),
                    count: customerCounts.papers,
                    content: () => <CustomerPapersTab customerId={id} />,
                  },
                ]
              : []),
            ...Object.entries(
              (groupHome ? undefined : config.lineTabs) ?? {},
            ).flatMap(([line, tab]) =>
              description?.lines.some((item) => item.key === line)
                ? [
                    {
                      value: tab.value,
                      label: t(tab.tab),
                      count: (
                        edits?.draft ??
                        draftOf(description, bundle?.record ?? {})
                      ).lines[line]?.length,
                      fields: [`lines.${line}`],
                      hidden: head.hiddenTabs?.includes(tab.value),
                      content: (page: RecordPageContextValue) => (
                        <InfoTab
                          page={page}
                          place={place}
                          config={formConfig}
                          description={description}
                          edits={edits}
                          onEdit={setEdits}
                          editing={boxEdit ? false : formOpen}
                          live={live}
                          sideHolds={summary.length > 0}
                          onStartEdit={() => setEditing(true)}
                          onLeaveEdit={(discard) => {
                            if (discard) setEdits(undefined);
                            setEditing(false);
                          }}
                          only={[line]}
                        />
                      ),
                    },
                  ]
                : [],
            ),
            ...(
              (groupHome ? undefined : CATALOG_PARTS[type]?.tabs)?.((key) =>
                t(key),
              ) ?? []
            ).map((tab) => ({
              ...tab,
              ...(warehouseHome && tab.value === 'stock'
                ? {
                    label: t('stockShort.view.held'),
                    content: (page: RecordPageContextValue) => (
                      <WarehouseViewStock page={page} />
                    ),
                  }
                : {}),
              count: head.counts?.[tab.value] ?? tab.count,
              hidden:
                // The overview of a short supplier page says what "Công nợ" said.
                (supplierHome && tab.value === 'debts') ||
                (head.hiddenTabs?.includes(tab.value) ?? tab.hidden),
            })),
          ],
          partyHome || lotHome
            ? 'overview'
            : groupHome
              ? 'members'
              : placeHome
                ? 'assets'
                : warehouseHome
                  ? 'stock'
                  : head.firstTab,
        )}
        saveInHeader={false}
        stateActionsLast={CATALOG_PARTS[type]?.actionsLast}
        stateActions={(page, head) => {
          const { bundle: current, editable } = page;
          const Own = CATALOG_PARTS[type]?.Actions;
          const own = Own && !editing ? <Own page={page} /> : null;
          const main =
            // The record's own answer: with record scope "Cá nhân" only the person's own records may be changed.
            // A narrow head does not draw it at all (the bar at the pane's foot edits): a button hidden by CSS would still count
            // as an action on the head's row and keep "…" on a row of its own under the close button (rule 36).
            !editing &&
            !live &&
            editable &&
            !head.narrowHead &&
            current.record.active !== false ? (
              <Button
                data-slot='catalog-edit'
                className='pointer-coarse:min-h-11 @max-xl/record:hidden'
                onClick={() => setEditing(true)}
              >
                <Pencil aria-hidden />
                {t('catalogForm.view.edit')}
                <Kbd className='pointer-coarse:hidden bg-primary-foreground/20 text-primary-foreground'>
                  E
                </Kbd>
              </Button>
            ) : current.record.active === false &&
              current.permissions.update ? (
              <Button
                variant='outline'
                className='pointer-coarse:min-h-11 pointer-coarse:min-w-11'
                title={t('catalogs.common.reactivate')}
                onClick={() =>
                  void actions.setActive(subjectOf(current.record), true)
                }
              >
                <RotateCcw aria-hidden />
                {/* A narrow head keeps the words for the code and name; the button is then its icon. */}
                <span className='@max-xl/record:sr-only'>
                  {t('catalogs.common.reactivate')}
                </span>
              </Button>
            ) : null;
          return own || main ? (
            <>
              {own}
              {main}
            </>
          ) : null;
        }}
        menuItems={({ record, permissions: own }) => [
          ...partyReports.map((item, at) => ({
            key: item.key,
            label: item.label,
            icon: item.icon,
            separatorBefore: at === 0,
            onSelect: () =>
              void navigate(
                `${item.to}?${new URLSearchParams({ ...item.query, parties: String(record.id) })}`,
              ),
          })),
          ...(own.update && canDisableCatalog(place.key)
            ? [
                {
                  key: 'active',
                  label: t(
                    record.active === false
                      ? 'catalogs.common.reactivate'
                      : 'catalogs.common.deactivate',
                  ),
                  icon: record.active === false ? RotateCcw : CircleOff,
                  separatorBefore: partyReports.length === 0,
                  // Unsaved changes would be lost to a record that then reads only.
                  disabled:
                    Boolean(
                      head.deactivateBlocked && record.active !== false,
                    ) ||
                    (dirty && record.active !== false),
                  description:
                    record.active === false
                      ? undefined
                      : head.deactivateBlocked,
                  onSelect: () =>
                    void actions.setActive(
                      subjectOf(record),
                      record.active === false,
                    ),
                },
              ]
            : []),
        ]}
        onDelete={({ record }) => actions.askDelete(subjectOf(record))}
        deleteBlocked={() => head.deleteBlocked}
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={deleted ? [] : [`documents/${type}`]}
      />
      {actions.dialog}
    </>
  );
}

/** Hands the record the page read to the summary hook, which lives above the page. */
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

/** The record's drawer of one catalog under one module: the shared record page over the list. */
/**
 * A record that opens on another tab than "Thông tin" (a variant opens on its stock, mock bien-the.html): that tab goes first, the
 * others keep their order. The page opens on the first tab and the tab bar shows them in this order.
 */
function firstTabFirst<Tab extends { readonly value: string }>(
  tabs: readonly Tab[],
  first: string | undefined,
): Tab[] {
  const at = first ? tabs.findIndex((tab) => tab.value === first) : -1;
  return at <= 0 ? [...tabs] : [tabs[at], ...tabs.filter((_, i) => i !== at)];
}

export function CatalogRecordPage({
  place,
}: {
  readonly place: CatalogPlace;
}): ReactElement {
  const { id = '' } = useParams();
  const config = useCatalogConfig(place.key);
  // A project of short forms reads and edits an item on a screen of its own.
  const shortEntry = useFeatureOff('fullEntry');
  const listPath =
    useCatalogLinks(place.module).listPath(config.key) ??
    `/${place.module}${place.path}`;
  // A project of short forms has one price table and no page of a price list.
  if (shortEntry && place.key === 'priceList')
    return <Navigate to={listPath} replace />;
  // Another record is another form: nothing typed follows along.
  return shortEntry && place.key === 'item' ? (
    <ItemRecord key={id} place={place} config={config} id={id} />
  ) : (
    <CatalogRecord key={id} place={place} config={config} id={id} />
  );
}
