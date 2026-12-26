import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftRight, ChevronDown, Ellipsis, RotateCcw } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { DatePicker } from '#components/date-picker';
import { DocDialog } from '#components/document-form';
import { useLinkTo } from '#components/record-page/use-link-to';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { useFeatureOff } from '#lib/features';
import { resolveDocumentLinks } from '#lib/document-links';

import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { routeKey } from '../../../routing/route-navigation.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useListData } from '#hooks/use-list-data';
import { useIsMobile } from '#hooks/use-mobile';
import { textOf } from '../doc-screen/text.js';
import { reasonOf, useAssetWrites } from './depreciation.js';
import { adjustButtons } from './adjust-model.js';
import {
  assetLedgerTo,
  depreciationEntryTo,
  showsAccountingLedger,
  showsDepreciationEntry,
} from './entry-links.js';
import {
  APPROVED_STATUSES,
  ASSET_KEY,
  SELL_PARAMS,
  wholeNumber,
} from './model.js';
import { newMovementTo } from './movements.js';

type Dialog = 'scrap' | 'split' | 'sell' | 'restore' | 'declare';

/** The add form of the asset maintenance (a catalog page of the group "Tài sản cố định"). */
const MAINTENANCE_NEW_PATH = '/fixed-assets/asset-maintenances/new';

/** The address of the "new" page of a document type, when the person may open it. */
function useCreatePath(): (type: string) => string | undefined {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  return useCallback(
    (type) => links.creates.find((entry) => entry.type === type)?.path,
    [links],
  );
}

/** The address of the general ledger, when the person may open the reports (`accounting.reports`). */
function useLedgerPath(): string | undefined {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  return useMemo(() => {
    const find = (
      list: readonly (typeof routes)[number][],
    ): (typeof routes)[number] | undefined => {
      for (const route of list) {
        if (route.name === 'accountingGeneralLedger') return route;
        const inner = route.children ? find(route.children) : undefined;
        if (inner) return inner;
      }
      return undefined;
    };
    const route = find(routes);
    return route && !denied.has(routeKey(route))
      ? '/accounting/reports/general-ledger'
      : undefined;
  }, [routes, denied]);
}

/** The words of a refused write: the reason's own sentence when the app has one. */
function useReasonText(): (error: unknown, fallback: string) => string {
  const { t } = useTranslation();
  return (error, fallback) => {
    const reason = reasonOf(error);
    if (!reason) return fallback;
    const key = `docs.errors.${reason}`;
    const said = t(key);
    return said !== key ? said : fallback;
  };
}

/**
 * The buttons of a card by its state (asset.js `refresh`): an approved, partly or fully depreciated card has the menu "Thao tác" with
 * Split, Transfer, Scrap and Sell; a scrapped card has the main button Restore; a sold one has none. The value adjustment and the
 * repair of the same menu are B20-4's. Each button asks what the server needs (the date of the scrap, the quantity of the split, the
 * quantity sold) and sends one Idempotency-Key per operation.
 */
export function AssetActions({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const record = page.bundle.record;
  const id = String(record.id);
  const approved = record.status === 'approved';
  const assetStatus = textOf(record.assetStatus);
  // Kế toán off: only the equipment's own buttons stay (the move, the repair, the maintenance); the value, the depreciation, the
  // scrap, the split and the sale are the books' (docs/design/tai-san-khong-ke-toan.md, 4.2).
  const booksOff = useFeatureOff('accounting');
  // A project of short forms moves a machine by the head's main button; the rest waits under "…" (mock `xem-tai-san`).
  const short = useFeatureOff('fullEntry');
  const phone = useIsMobile();
  const navigate = useNavigate();
  const canScrap = useDocumentCan(ASSET_KEY, 'scrap').can;
  const canRestore = useDocumentCan(ASSET_KEY, 'restore').can;
  const canUpdate = useDocumentCan(ASSET_KEY, 'update').can;
  const canMove = useDocumentCan('assetMovement', 'create').can;
  const canSell = useDocumentCan('salesInvoice', 'create').can;
  const canAdjust = useDocumentCan('assetValueAdjustment', 'create').can;
  const canRepair = useDocumentCan('assetRepair', 'create').can;
  const canMaintain = useDocumentCan('assetMaintenance', 'create').can;
  const createPath = useCreatePath();
  const salesPath = createPath('salesInvoice');
  const adjustPath = createPath('assetValueAdjustment');
  const repairPath = createPath('assetRepair');
  const maintainPath = MAINTENANCE_NEW_PATH;
  const canEntry = useDocumentCan('journalEntry', 'create').can;
  const journalPath = createPath('journalEntry');
  const ledgerPath = useLedgerPath();
  const categoryId = textOf(record.assetCategory);
  // `should_show_accounting_ledger` asks the category whether it keeps capital work in progress.
  const category = useListData<{ data: Record<string, unknown> }>(
    `documents/assetCategory/records/${encodeURIComponent(categoryId)}`,
    { active: approved && Boolean(categoryId) && Boolean(ledgerPath) },
  );
  const [dialog, setDialog] = useState<Dialog | null>(null);
  if (!approved) return null;
  const live = APPROVED_STATUSES.includes(assetStatus);
  // asset.js `refresh`: "Create" has the value adjustment and the repair for an approved or partly depreciated card; a fully depreciated
  // card has the repair only. A card out of order has none of them (the repair that put it there is the one to open).
  const buttons = adjustButtons({
    approved,
    assetStatus,
    canAdjust: !booksOff && canAdjust && Boolean(adjustPath),
    canRepair: canRepair && Boolean(repairPath),
  });
  const entry = showsDepreciationEntry({
    approved,
    assetStatus,
    calculateDepreciation: record.calculateDepreciation,
    canCreateEntry: !booksOff && canEntry && Boolean(journalPath),
  });
  const ledger = showsAccountingLedger({
    approved,
    assetStatus,
    assetType: textOf(record.assetType),
    hasPurchaseInvoice: Boolean(textOf(record.purchaseInvoice)),
    enableCwipAccounting: category.data?.data.enableCwipAccounting === true,
    canOpenLedger: !booksOff && Boolean(ledgerPath),
  });
  const items = [
    ...(buttons.adjust
      ? [
          {
            key: 'adjust' as const,
            label: t('accounting.assetAdjustActions.adjust'),
          },
        ]
      : []),
    ...(buttons.repair
      ? [
          {
            key: 'repair' as const,
            label: t('accounting.assetAdjustActions.repair'),
          },
        ]
      : []),
    ...(entry
      ? [
          {
            key: 'entry' as const,
            label: t('accounting.assetActions.depreciationEntry'),
          },
        ]
      : []),
    ...(live && canUpdate && !booksOff
      ? [{ key: 'split' as const, label: t('accounting.assetActions.split') }]
      : []),
    // asset.js:141 `maintain_asset`: a card that needs maintenance opens a new Asset Maintenance for itself.
    ...(live && canMaintain && record.maintenanceRequired === true
      ? [
          {
            key: 'maintain' as const,
            label: t('accounting.assetActions.maintain'),
          },
        ]
      : []),
    // TS0: a card made while Kế toán was off, or without a cost, is given its cost once (ERPNext "existing asset").
    ...(!booksOff &&
    approved &&
    canUpdate &&
    assetStatus === 'submitted' &&
    !textOf(record.purchaseInvoice) &&
    !textOf(record.purchaseReceipt) &&
    Number(textOf(record.netPurchaseAmount) || 0) === 0
      ? [{ key: 'declare' as const, label: t('assetsOwn.declare.action') }]
      : []),
    ...(live && canMove
      ? [{ key: 'move' as const, label: t('accounting.assetActions.move') }]
      : []),
    ...(live && canScrap && !booksOff
      ? [{ key: 'scrap' as const, label: t('accounting.assetActions.scrap') }]
      : []),
    ...(live && canSell && salesPath && !booksOff
      ? [{ key: 'sell' as const, label: t('accounting.assetActions.sell') }]
      : []),
    ...(ledger
      ? [
          {
            key: 'ledger' as const,
            label: t('accounting.assetActions.accountingLedger'),
          },
        ]
      : []),
  ];
  const moveLeads = short && items.some((item) => item.key === 'move');
  const rest = moveLeads ? items.filter((item) => item.key !== 'move') : items;
  return (
    <>
      {rest.length ? (
        <MenuOfActions
          compact={moveLeads}
          items={rest}
          assetId={id}
          paths={{
            adjust: adjustPath,
            repair: repairPath,
            entry: journalPath,
            ledger: ledgerPath,
            maintain: maintainPath,
          }}
          availableForUseDate={textOf(record.availableForUseDate) || null}
          onOpen={(key) => setDialog(key)}
        />
      ) : null}
      {moveLeads ? (
        <Button
          type='button'
          className='pointer-coarse:min-h-11'
          data-action='asset-move'
          onClick={() => void navigate(newMovementTo(id))}
        >
          <ArrowLeftRight data-icon='inline-start' aria-hidden />
          {/* A phone's foot also holds "In" and the machine's button: the short word. */}
          {phone || short
            ? t('accounting.assetScreen.movementsTab')
            : t('accounting.assetActions.move')}
        </Button>
      ) : null}
      {assetStatus === 'scrapped' && canRestore ? (
        <Button
          type='button'
          className='pointer-coarse:min-h-11'
          data-action='asset-restore'
          onClick={() => setDialog('restore')}
        >
          <RotateCcw data-icon='inline-start' aria-hidden />
          {t('accounting.assetActions.restore')}
        </Button>
      ) : null}
      {dialog === 'scrap' ? (
        <ScrapDialog page={page} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'restore' ? (
        <RestoreDialog page={page} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'declare' ? (
        <DeclareCostDialog page={page} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'split' ? (
        <SplitDialog page={page} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'sell' && salesPath ? (
        <SellDialog
          page={page}
          salesPath={salesPath}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}

function MenuOfActions({
  items,
  assetId,
  paths,
  availableForUseDate,
  onOpen,
  compact = false,
}: {
  /** "…" alone, beside a main button of the head. */
  readonly compact?: boolean;
  readonly items: readonly {
    readonly key:
      Dialog | 'move' | 'adjust' | 'repair' | 'entry' | 'ledger' | 'maintain';
    readonly label: string;
  }[];
  readonly assetId: string;
  /** Where the value adjustment and the repair forms open (they start from this card: `?fromAsset=<id>`). */
  readonly paths: Readonly<{
    adjust: string | undefined;
    repair: string | undefined;
    /** The journal entry's form (Depreciation Entry) and the general ledger (Accounting Ledger). */
    entry: string | undefined;
    ledger: string | undefined;
    /** The new maintenance form, which opens for this card (`?asset=<id>`). */
    maintain: string | undefined;
  }>;
  readonly availableForUseDate: string | null;
  readonly onOpen: (key: Dialog) => void;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant='outline'
            className='pointer-coarse:min-h-11'
            data-action='asset-actions'
          />
        }
      >
        {compact ? (
          <>
            <Ellipsis aria-hidden />
            <span className='sr-only'>{t('accounting.assetActions.menu')}</span>
          </>
        ) : (
          <>
            {t('accounting.assetActions.menu')}
            <ChevronDown data-icon='inline-end' aria-hidden />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-auto min-w-44'>
        {items.map((item) => (
          <DropdownMenuItem
            key={item.key}
            className='pointer-coarse:min-h-11'
            data-action={`asset-${item.key}`}
            onClick={() => {
              if (item.key === 'move') void navigate(newMovementTo(assetId));
              else if (item.key === 'maintain') {
                if (paths.maintain)
                  void navigate(
                    `${paths.maintain}?referenceDoctype=asset&asset=${encodeURIComponent(assetId)}`,
                  );
              } else if (item.key === 'entry') {
                if (paths.entry)
                  void navigate(depreciationEntryTo(paths.entry, assetId));
              } else if (item.key === 'ledger') {
                if (paths.ledger)
                  void navigate(
                    assetLedgerTo(paths.ledger, {
                      id: assetId,
                      availableForUseDate,
                    }),
                  );
              } else if (item.key === 'adjust' || item.key === 'repair') {
                const path = paths[item.key];
                if (path)
                  void navigate(
                    `${path}?fromAsset=${encodeURIComponent(assetId)}`,
                  );
              } else onOpen(item.key);
            }}
          >
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Khai nguyên giá" (docs/design/tai-san-khong-ke-toan.md, 7): the cost, the depreciation already booked and the first day of
 * depreciation, as ERPNext enters an existing asset. Nothing is booked and no earlier period is depreciated.
 */
function DeclareCostDialog({
  page,
  onClose,
}: {
  readonly page: RecordPageContextValue;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const writes = useAssetWrites();
  const reasonText = useReasonText();
  const [cost, setCost] = useState('');
  const [accumulated, setAccumulated] = useState('0');
  const [booked, setBooked] = useState('0');
  const [start, setStart] = useState('');
  const [calculate, setCalculate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const num = (value: string): number =>
    Number(value.replaceAll(/[\s,.]/gu, ''));
  async function run(): Promise<void> {
    if (!(num(cost) > 0)) {
      setProblem(t('assetsOwn.declare.costRequired'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await writes.declareCost(String(page.bundle.record.id), {
        netPurchaseAmount: num(cost),
        openingAccumulatedDepreciation: num(accumulated),
        openingNumberOfBookedDepreciations: num(booked),
        calculateDepreciation: calculate,
        ...(start ? { depreciationStartDate: start } : {}),
      });
      toaster.show({ type: 'success', title: t('assetsOwn.declare.done') });
      page.reload();
      onClose();
    } catch (error) {
      setProblem(reasonText(error, t('assetsOwn.declare.failed')));
    } finally {
      setBusy(false);
    }
  }
  const field = (
    id: string,
    label: string,
    value: string,
    set: (next: string) => void,
  ) => (
    <div className='grid gap-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode='numeric'
        className='h-10 pointer-coarse:h-11'
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </div>
  );
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      busy={busy}
      kind={t('accounting.asset.title')}
      title={t('assetsOwn.declare.action')}
      primary={{
        label: t('assetsOwn.declare.confirm'),
        disabled: busy,
        onSelect: () => void run(),
      }}
    >
      <div
        className='grid gap-3 p-4 sm:px-(--overlay-pad)'
        data-slot='asset-declare-dialog'
      >
        {/* A long note does not fit the dialog's one-row foot (it squeezed to a column): it is the first line of the body. */}
        <p className='text-sm text-muted-foreground'>
          {t('assetsOwn.declare.note')}
        </p>
        {field(
          'asset-declare-cost',
          t('assetsOwn.declare.cost'),
          cost,
          setCost,
        )}
        <label className='flex items-center gap-2 text-sm'>
          <input
            type='checkbox'
            checked={calculate}
            onChange={(event) => setCalculate(event.target.checked)}
          />
          {t('assetsOwn.declare.calculate')}
        </label>
        {calculate ? (
          <>
            {field(
              'asset-declare-accumulated',
              t('assetsOwn.declare.accumulated'),
              accumulated,
              setAccumulated,
            )}
            {field(
              'asset-declare-booked',
              t('assetsOwn.declare.booked'),
              booked,
              setBooked,
            )}
            <div className='grid gap-1.5'>
              <Label htmlFor='asset-declare-start'>
                {t('assetsOwn.declare.start')}
              </Label>
              <DatePicker
                id='asset-declare-start'
                label={t('assetsOwn.declare.start')}
                value={start}
                clearable
                onChange={setStart}
              />
            </div>
          </>
        ) : null}
        {problem ? (
          <Alert variant='destructive' role='alert'>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}

/** asset.js `erpnext.asset.scrap_asset` (:951): "Enter date to scrap asset", the date starts empty and is required. */
function ScrapDialog({
  page,
  onClose,
}: {
  readonly page: RecordPageContextValue;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const writes = useAssetWrites();
  const reasonText = useReasonText();
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function run(): Promise<void> {
    if (!date) {
      setProblem(t('accounting.assetActions.scrapDateRequired'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await writes.scrap(String(page.bundle.record.id), date);
      toaster.show({
        type: 'success',
        title: t('accounting.assetActions.scrapped'),
      });
      page.reload();
      onClose();
    } catch (error) {
      setProblem(reasonText(error, t('accounting.assetActions.scrapFailed')));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      busy={busy}
      kind={t('accounting.asset.title')}
      title={t('accounting.assetActions.scrap')}
      note={t('accounting.assetActions.scrapNote')}
      primary={{
        label: t('accounting.assetActions.scrapConfirm'),
        destructive: true,
        disabled: busy,
        onSelect: () => void run(),
      }}
    >
      <div
        className='grid gap-3 p-4 sm:px-(--overlay-pad)'
        data-slot='asset-scrap-dialog'
      >
        <p className='text-sm'>{t('accounting.assetActions.scrapText')}</p>
        <div className='grid gap-1.5'>
          <Label htmlFor='asset-scrap-date'>
            {t('accounting.assetActions.scrapDate')}
          </Label>
          <DatePicker
            id='asset-scrap-date'
            label={t('accounting.assetActions.scrapDate')}
            value={date}
            clearable={false}
            onChange={setDate}
          />
        </div>
        {problem ? (
          <Alert variant='destructive' role='alert'>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}

/** asset.js `erpnext.asset.restore_asset`: "Do you really want to restore this scrapped asset?" */
function RestoreDialog({
  page,
  onClose,
}: {
  readonly page: RecordPageContextValue;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const writes = useAssetWrites();
  const reasonText = useReasonText();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function run(): Promise<void> {
    setBusy(true);
    setProblem(null);
    try {
      await writes.restore(String(page.bundle.record.id));
      toaster.show({
        type: 'success',
        title: t('accounting.assetActions.restored'),
      });
      page.reload();
      onClose();
    } catch (error) {
      setProblem(reasonText(error, t('accounting.assetActions.restoreFailed')));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      busy={busy}
      kind={t('accounting.asset.title')}
      title={t('accounting.assetActions.restore')}
      primary={{
        label: t('accounting.assetActions.restoreConfirm'),
        disabled: busy,
        onSelect: () => void run(),
      }}
    >
      <div
        className='grid gap-3 p-4 sm:px-(--overlay-pad)'
        data-slot='asset-restore-dialog'
      >
        <p className='text-sm'>{t('accounting.assetActions.restoreText')}</p>
        {problem ? (
          <Alert variant='destructive' role='alert'>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}

/** asset.js `split_asset`: asks "Split Qty"; the new card takes that many and the card keeps the rest. */
function SplitDialog({
  page,
  onClose,
}: {
  readonly page: RecordPageContextValue;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const navigate = useNavigate();
  const linkTo = useLinkTo();
  const writes = useAssetWrites();
  const reasonText = useReasonText();
  const total = Number(page.bundle.record.assetQuantity ?? 1);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const quantity = wholeNumber(text);
  async function run(): Promise<void> {
    if (quantity === undefined || quantity < 1 || quantity >= total) {
      setProblem(t('accounting.assetActions.splitRange', { total }));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const done = await writes.split(String(page.bundle.record.id), quantity);
      toaster.show({
        type: 'success',
        title: t('accounting.assetActions.splitDone', {
          number: done.number ?? '',
        }),
      });
      onClose();
      const made = linkTo(ASSET_KEY, done.id);
      if (made) void navigate(made);
    } catch (error) {
      setProblem(reasonText(error, t('accounting.assetActions.splitFailed')));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      busy={busy}
      kind={t('accounting.asset.title')}
      title={t('accounting.assetActions.split')}
      primary={{
        label: t('accounting.assetActions.splitConfirm'),
        disabled: busy,
        onSelect: () => void run(),
      }}
    >
      <div
        className='grid gap-3 p-4 sm:px-(--overlay-pad)'
        data-slot='asset-split-dialog'
      >
        <p className='text-sm'>
          {t('accounting.assetActions.splitText', { total })}
        </p>
        <div className='grid gap-1.5'>
          <Label htmlFor='asset-split-qty'>
            {t('accounting.assetActions.splitQuantity')}
          </Label>
          <Input
            id='asset-split-qty'
            inputMode='numeric'
            className='h-10 pointer-coarse:h-11'
            value={text}
            aria-invalid={problem ? true : undefined}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        {problem ? (
          <Alert variant='destructive' role='alert'>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}

/**
 * asset.js `sell_asset`: asks "Sell Qty" (required, above zero, not above the card's quantity) and, when it is less than the quantity,
 * says the rest will be split into a new card; then opens a new sales invoice with the card in its first row. The new invoice reads
 * `?fromAsset=<id>&sellQty=<n>`.
 */
function SellDialog({
  page,
  salesPath,
  onClose,
}: {
  readonly page: RecordPageContextValue;
  readonly salesPath: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const total = Number(page.bundle.record.assetQuantity ?? 1);
  const [text, setText] = useState(String(total));
  const [problem, setProblem] = useState<string | null>(null);
  const quantity = wholeNumber(text);
  function go(): void {
    if (quantity === undefined || quantity < 1 || quantity > total) {
      setProblem(t('accounting.assetActions.sellRange', { total }));
      return;
    }
    onClose();
    void navigate(
      `${salesPath}?${SELL_PARAMS.asset}=${encodeURIComponent(String(page.bundle.record.id))}&${SELL_PARAMS.quantity}=${quantity}`,
    );
  }
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      kind={t('accounting.asset.title')}
      title={t('accounting.assetActions.sell')}
      primary={{
        label: t('accounting.assetActions.sellConfirm'),
        onSelect: go,
      }}
    >
      <div
        className='grid gap-3 p-4 sm:px-(--overlay-pad)'
        data-slot='asset-sell-dialog'
      >
        <div className='grid gap-1.5'>
          <Label htmlFor='asset-sell-qty'>
            {t('accounting.assetActions.sellQuantity')}
          </Label>
          <Input
            id='asset-sell-qty'
            inputMode='numeric'
            className='h-10 pointer-coarse:h-11'
            value={text}
            aria-invalid={problem ? true : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setProblem(null);
            }}
          />
        </div>
        {quantity !== undefined && quantity >= 1 && quantity < total ? (
          <Alert data-slot='asset-sell-split-note'>
            <AlertDescription>
              {t('accounting.assetActions.sellSplitNote', {
                rest: total - quantity,
              })}
            </AlertDescription>
          </Alert>
        ) : null}
        {problem ? (
          <Alert variant='destructive' role='alert'>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}
