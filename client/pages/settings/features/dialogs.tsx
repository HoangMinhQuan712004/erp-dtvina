/**
 * The questions of the screen (docs/design/mockups/tat-phan-he.html, `?s=hoi-ke-toan`, `ke-toan-bi-chan`,
 * `hoi-nhom-hang`, `bat-lai`): switching a part off says what goes with it first, what blocks it has a link to where it
 * is removed, and switching it back on says what comes back.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  BookOpenCheck,
  CalendarRange,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  MessageSquareQuote,
  ClipboardPen,
  Coins,
  Layers,
  ScanBarcode,
  CalendarClock,
  GitBranch,
  ShieldCheck,
  Hash,
  Database,
  CalendarCheck,
  Hammer,
  MapPin,
  Store,
  EyeOff,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  Scale,
  Shapes,
  Warehouse,
  type LucideIcon,
  Truck,
  Undo2,
  Wrench,
} from 'lucide-react';
import {
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useNavigate } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import { IconTile } from '#components/icon-tile';
import { FormDialog, OverlayFooter, OverlayHeader } from '#components/overlay';
import { TileLead } from '#components/overlay/overlay-header';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Checkbox } from '#components/ui/checkbox';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import type { FeatureKey } from '#lib/features';
import { moduleByKey } from '#lib/module-map';

import { useRouteTree } from '../../../routing/route-context.js';
import { findRoute } from '../find-route.js';
import {
  ITEM_GROUP_PATH,
  titleKey,
  TONES_OF,
  type Blocker,
  type FeatureItem,
  type FeatureView,
  type ItemGroupPreview,
} from './model.js';
import { useDocumentsText } from './documents-text.js';

export interface SaveFailure {
  /** `stale`: changed by someone else meanwhile; `other`: not reached or refused. */
  readonly kind: 'stale' | 'other';
}

interface Common {
  readonly item: FeatureItem;
  readonly view: FeatureView;
  readonly busy: boolean;
  readonly failure: SaveFailure | undefined;
  readonly onClose: () => void;
  /** Reads the screen again after a stale save. */
  readonly onReload: () => void;
}

const partOf = (view: FeatureView, key: FeatureKey): FeatureItem | undefined =>
  view.items.find((item) => item.key === key);

function iconOf(key: FeatureKey): ComponentType<{ className?: string }> {
  if (key === 'itemGroup') return Shapes;
  if (key === 'foreignCurrency') return Coins;
  if (key === 'itemBarcodes') return ScanBarcode;
  if (key === 'itemVariants') return Layers;
  if (key === 'serialNumbers') return Hash;
  if (key === 'batchExpiry') return CalendarClock;
  if (key === 'traceability') return GitBranch;
  if (key === 'qualityInspection') return ShieldCheck;
  if (key === 'assetStock') return Wrench;
  if (key === 'materialRequests') return ClipboardPen;
  if (key === 'quotations') return Scale;
  if (key === 'purchaseReturns') return Undo2;
  if (key === 'landedCosts') return Truck;
  if (key === 'buyingLists') return ReceiptText;
  if (key === 'salesQuotes') return MessageSquareQuote;
  if (key === 'salesOrdering') return ClipboardList;
  if (key === 'salesPos') return Store;
  if (key === 'salesTaxLocations') return MapPin;
  if (key === 'periodValuation') return CalendarCheck;
  if (key === 'assetMaintenance') return Hammer;
  return key === 'purchaseOrdering' ? ClipboardList : moduleByKey(key).icon;
}

function header(
  item: FeatureItem,
  eyebrow: string,
  title: string,
): ReactElement {
  return (
    <OverlayHeader
      lead={<TileLead icon={iconOf(item.key)} tone={TONES_OF[item.key]} />}
      eyebrow={eyebrow}
      title={title}
    />
  );
}

function Failure({ failure }: { readonly failure: SaveFailure }): ReactElement {
  const { t } = useTranslation();
  return (
    <Alert variant='destructive'>
      <CircleAlert />
      <AlertTitle>{t(`features.failure.${failure.kind}Title`)}</AlertTitle>
      <AlertDescription>
        {t(`features.failure.${failure.kind}Text`)}
      </AlertDescription>
    </Alert>
  );
}

function Fact({
  icon: Icon,
  title,
  text,
}: {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly text?: string;
}): ReactElement {
  return (
    <li className='flex gap-3'>
      <Icon
        aria-hidden
        className='mt-0.5 size-4 shrink-0 text-muted-foreground'
      />
      <div className='min-w-0'>
        <b className='block text-13 font-semibold'>{title}</b>
        {text ? (
          <span className='text-13 text-muted-foreground'>{text}</span>
        ) : null}
      </div>
    </li>
  );
}

const Heading = ({ children }: { readonly children: ReactNode }) => (
  <h3 className='mb-2 text-13 font-semibold'>{children}</h3>
);

function PartTile({
  part,
  text,
  trailing,
}: {
  readonly part: FeatureItem;
  readonly text: string;
  readonly trailing?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex min-w-0 items-center gap-2.5 rounded-lg border p-2.5'>
      <IconTile icon={iconOf(part.key)} tone={TONES_OF[part.key]} size={32} />
      <span className='min-w-0'>
        <b className='block text-13 font-semibold'>{t(titleKey(part.key))}</b>
        <span className='block text-12 text-muted-foreground'>{text}</span>
      </span>
      {trailing}
    </span>
  );
}

/** "Tắt Kế toán?": what goes with it, then what stays. */
export function TurnOffDialog({
  item,
  view,
  busy,
  failure,
  onClose,
  onReload,
  onConfirm,
}: Common & { readonly onConfirm: () => void }): ReactElement {
  const { t } = useTranslation();
  const documents = useDocumentsText();
  const also = item.alsoTurnsOff.flatMap((key) => partOf(view, key) ?? []);
  const name = t(titleKey(item.key));
  const stale = failure?.kind === 'stale';
  const accounting = item.key === 'accounting';
  // Foreign currencies are not a part one opens: fields and reports go from the screens of every subsystem.
  const currency = item.key === 'foreignCurrency';
  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={busy}
      header={header(item, t('features.off.eyebrow'), name)}
      footer={
        <OverlayFooter
          primary={{
            label: stale
              ? t('features.failure.reload')
              : failure
                ? t('features.failure.retry')
                : also.length
                  ? t('features.off.confirmMany', { count: also.length + 1 })
                  : t('features.off.confirm', { name }),
            onClick: stale ? onReload : onConfirm,
            busy,
            pendingLabel: t('features.off.working'),
          }}
          cleanText={busy ? t('features.off.working') : t('features.off.now')}
          onCancel={onClose}
          cancelLabel={t('actions.cancel')}
        />
      }
    >
      <div className='flex flex-col gap-4'>
        {also.length ? (
          <section>
            <Heading>
              {t('features.off.also', { count: also.length, name })}
            </Heading>
            <div className='grid gap-2 sm:grid-cols-3'>
              {also.map((part) => (
                <PartTile key={part.key} part={part} text={documents(part)} />
              ))}
            </div>
          </section>
        ) : null}
        <section className={also.length ? 'border-t pt-4' : undefined}>
          <Heading>{t('features.off.after')}</Heading>
          <ul className='flex flex-col gap-3'>
            <Fact
              icon={EyeOff}
              title={t(
                currency
                  ? 'features.off.currencyHidden'
                  : also.length
                    ? 'features.off.closedMany'
                    : 'features.off.closed',
                { count: also.length + 1 },
              )}
              text={t(
                currency
                  ? 'features.off.currencyHiddenText'
                  : 'features.off.closedText',
              )}
            />
            <Fact
              icon={Database}
              title={t('features.off.kept')}
              text={t('features.off.keptText')}
            />
            {accounting && partOf(view, 'stock')?.enabled ? (
              <Fact
                icon={Warehouse}
                title={t('features.off.stockStays')}
                text={t('features.off.stockStaysText')}
              />
            ) : null}
          </ul>
        </section>
        {failure ? <Failure failure={failure} /> : null}
      </div>
    </FormDialog>
  );
}

/** Where each blocker is removed: the page's route name, and the words of its link. */
const PLACE: Readonly<
  Record<
    Exclude<Blocker['code'], 'NO_DEFAULT_ITEM_GROUP'>,
    [string, LucideIcon]
  >
> = {
  FROZEN_DATE: ['accountingClosing', LockKeyhole],
  CLOSED_PERIODS: ['accountingAccountingPeriods', CalendarRange],
  PERIOD_CLOSING_VOUCHERS: ['accountingPeriodClosings', BookOpenCheck],
  BUDGETS: ['accountingBudgets', BookOpenCheck],
  MANDATORY_DIMENSIONS: ['accountingAccountingDimensions', Shapes],
  FOREIGN_ACCOUNTS: ['accountingAccounts', Coins],
  FOREIGN_ENTRIES: ['accountingGeneralLedger', BookOpenCheck],
  FOREIGN_DOCUMENTS: ['purchaseInvoices', Coins],
  VARIANTS_IN_USE: ['stockItems', Layers],
  SERIALS_IN_STOCK: ['stockSerialNos', Hash],
  SERIAL_DRAFTS: ['stockEntries', Hash],
  SERIAL_ITEMS: ['stockItems', Hash],
  EXPIRY_LOTS: ['stockBatches', CalendarClock],
  EXPIRY_ITEMS: ['stockItems', CalendarClock],
  PERIOD_METHOD_IN_USE: ['generalStockSettings', CalendarCheck],
  VAT_DIRECT_IN_USE: ['accountingCompany', MapPin],
};

export function BlockedDialog({
  item,
  blockers,
  onClose,
  onCheck,
  busy,
}: {
  readonly item: FeatureItem;
  readonly blockers: readonly Blocker[];
  readonly onClose: () => void;
  readonly onCheck: () => void;
  readonly busy: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const navigate = useNavigate();
  const shown = blockers.filter(
    (blocker): blocker is Blocker & { code: keyof typeof PLACE } =>
      blocker.code in PLACE,
  );
  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      header={header(
        item,
        t('features.blocked.eyebrow'),
        t(titleKey(item.key)),
      )}
      footer={
        <OverlayFooter
          primary={{
            label: (
              <>
                <RefreshCw aria-hidden />
                {t('features.blocked.check')}
              </>
            ),
            onClick: onCheck,
            busy,
          }}
          cleanText={t('features.blocked.then')}
          onCancel={onClose}
          cancelLabel={t('features.blocked.close')}
        />
      }
    >
      <Heading>
        {t(
          item.key === 'foreignCurrency'
            ? 'features.blocked.titleCurrency'
            : 'features.blocked.title',
          { count: shown.length },
        )}
      </Heading>
      <p className='-mt-1 mb-3 text-13 text-muted-foreground'>
        {t(
          item.key === 'foreignCurrency'
            ? 'features.blocked.whyCurrency'
            : 'features.blocked.why',
        )}
      </p>
      <ul className='flex flex-col gap-2'>
        {shown.map((blocker) => {
          const [route, Icon] = PLACE[blocker.code];
          const path = findRoute(routes, route)?.path;
          const body = (
            <>
              <IconTile icon={Icon} tone='amber' size={32} />
              <span className='min-w-0 flex-1'>
                <b className='block text-13 font-semibold'>
                  {t(`features.blockers.${blocker.code}.title`, {
                    count: blocker.count ?? 0,
                    date: blocker.date ? dayText(blocker.date) : '',
                  })}
                </b>
                <span className='block text-12 text-muted-foreground'>
                  {t(`features.blockers.${blocker.code}.text`)}
                </span>
              </span>
              {path ? (
                <span className='inline-flex shrink-0 items-center gap-1 text-13 font-medium text-primary'>
                  {t(`features.blockers.${blocker.code}.open`)}
                  <ChevronRight aria-hidden className='size-4' />
                </span>
              ) : null}
            </>
          );
          const frame =
            'flex min-h-11 flex-wrap items-center gap-3 rounded-lg border p-3 text-left';
          return (
            <li key={blocker.code}>
              {path ? (
                <Link
                  to={path}
                  className={`${frame} outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50`}
                  onClick={(event) => {
                    event.preventDefault();
                    onClose();
                    void navigate(path);
                  }}
                >
                  {body}
                </Link>
              ) : (
                <div className={frame}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </FormDialog>
  );
}

/** "Tắt Nhóm hàng": the group new items go to, and what of the other groups stays in force. */
export function ItemGroupDialog({
  item,
  busy,
  failure,
  onClose,
  onReload,
  onConfirm,
}: Common & {
  readonly onConfirm: (defaultGroup: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const read = useListData<{ data: ItemGroupPreview }>(ITEM_GROUP_PATH);
  const preview = read.data?.data;
  const [picked, setPicked] = useState<string>();
  const group = picked ?? preview?.defaultGroup?.id ?? null;
  const num = (value: number): string =>
    new Intl.NumberFormat(i18n.language).format(value);
  const settingText = (setting: { field: string; value: string }): string =>
    setting.field === 'retailMargin'
      ? t('features.itemGroup.margin', { value: setting.value })
      : `${t(`catalogs.fields.${setting.field}`, { defaultValue: setting.field })} ${setting.value}`;
  const stale = failure?.kind === 'stale';
  const name = t(titleKey(item.key));
  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={busy}
      header={header(item, t('features.itemGroup.eyebrow'), name)}
      footer={
        <OverlayFooter
          primary={{
            label: stale
              ? t('features.failure.reload')
              : t('features.off.confirm', { name }),
            onClick: stale
              ? onReload
              : () => {
                  if (group) onConfirm(group);
                },
            disabled: !stale && !group,
            busy,
            pendingLabel: t('features.off.working'),
          }}
          cleanText={
            group ? t('features.off.now') : t('features.itemGroup.pickFirst')
          }
          onCancel={onClose}
          cancelLabel={t('actions.cancel')}
        />
      }
    >
      <div className='flex flex-col gap-4'>
        <section className='flex flex-col gap-1.5'>
          <span className='text-13 font-medium'>
            {t('features.itemGroup.newItems')}{' '}
            <i aria-hidden className='text-destructive not-italic'>
              *
            </i>
          </span>
          <div className='max-w-80'>
            <CatalogPicker
              id='features-item-group'
              label={t('features.itemGroup.newItems')}
              noun={t('features.itemGroup.noun')}
              source='documents/item/options/itemGroup'
              value={group}
              icon={Shapes}
              tone='teal'
              onChange={(next) => setPicked(next ?? undefined)}
            />
          </div>
          <span className='text-12 text-muted-foreground'>
            {preview?.defaultGroup
              ? t('features.itemGroup.current')
              : t('features.itemGroup.none')}
          </span>
        </section>
        {preview && preview.items > 0 ? (
          <section className='border-t pt-4'>
            <Heading>
              {preview.defaultGroup
                ? t('features.itemGroup.kept', {
                    count: preview.otherGroupItems,
                    formatted: num(preview.otherGroupItems),
                  })
                : t('features.itemGroup.keptAll', {
                    count: preview.items,
                    formatted: num(preview.items),
                  })}
            </Heading>
            {preview.withSettings.length ? (
              <>
                <p className='-mt-1 mb-2 text-13 text-muted-foreground'>
                  {t('features.itemGroup.own', {
                    count: preview.withSettings.length,
                  })}
                </p>
                <div className='overflow-x-auto rounded-lg border'>
                  <table
                    data-column-lines
                    className='w-full text-13 [&_td]:border-t [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:px-2.5 [&_th]:py-1.5 [&_tr>*+*]:border-l'
                  >
                    <thead className='bg-(--table-head) text-12 text-muted-foreground'>
                      <tr>
                        <th className='text-left font-medium'>
                          {t('features.itemGroup.group')}
                        </th>
                        <th className='text-right font-medium'>
                          {t('features.itemGroup.items')}
                        </th>
                        <th className='text-left font-medium'>
                          {t('features.itemGroup.settings')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.withSettings.map((row) => (
                        <tr key={row.id}>
                          <td className='font-semibold'>{row.name}</td>
                          <td className='text-right tabular-nums'>
                            {num(row.items)}
                          </td>
                          <td>{row.settings.map(settingText).join(', ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </section>
        ) : null}
        <ul className='border-t pt-4'>
          <Fact
            icon={EyeOff}
            title={t('features.itemGroup.hidden')}
            text={t('features.itemGroup.hiddenText')}
          />
        </ul>
        {failure ? <Failure failure={failure} /> : null}
      </div>
    </FormDialog>
  );
}

/** "Bật lại Kế toán": what was switched off with it may come back now, each one chosen. */
export function TurnOnDialog({
  item,
  view,
  busy,
  failure,
  onClose,
  onReload,
  onConfirm,
}: Common & {
  readonly onConfirm: (alsoEnable: readonly FeatureKey[]) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const documents = useDocumentsText();
  const [left, setLeft] = useState<ReadonlySet<FeatureKey>>(new Set());
  const offered = item.turnsBackOnWith.flatMap(
    (key) => partOf(view, key) ?? [],
  );
  const chosen = offered.filter((part) => !left.has(part.key));
  const name = t(titleKey(item.key));
  const posted = item.stockVouchersPosted ?? 0;
  const stale = failure?.kind === 'stale';
  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={busy}
      header={header(item, t('features.on.eyebrow'), name)}
      footer={
        <OverlayFooter
          primary={{
            label: stale
              ? t('features.failure.reload')
              : chosen.length
                ? t('features.on.confirmMany', { count: chosen.length + 1 })
                : t('features.on.confirm', { name }),
            onClick: stale
              ? onReload
              : () => onConfirm(chosen.map((part) => part.key)),
            busy,
            pendingLabel: t('features.on.working'),
          }}
          cleanText={t('features.on.note')}
          onCancel={onClose}
          cancelLabel={t('actions.cancel')}
        />
      }
    >
      <div className='flex flex-col gap-4'>
        {offered.length ? (
          <section>
            <Heading>{t('features.on.together')}</Heading>
            <p className='-mt-1 mb-3 text-13 text-muted-foreground'>
              {t('features.on.togetherText', { name })}
            </p>
            <div className='grid gap-2 sm:grid-cols-3'>
              {offered.map((part) => (
                <label key={part.key} className='grid cursor-pointer'>
                  <PartTile
                    part={part}
                    text={documents(part)}
                    trailing={
                      <Checkbox
                        className='ml-auto'
                        checked={!left.has(part.key)}
                        onCheckedChange={(checked) =>
                          setLeft((held) => {
                            const next = new Set(held);
                            if (checked) next.delete(part.key);
                            else next.add(part.key);
                            return next;
                          })
                        }
                      />
                    }
                  />
                </label>
              ))}
            </div>
          </section>
        ) : null}
        {posted > 0 ? (
          <ul className={offered.length ? 'border-t pt-4' : undefined}>
            <Fact
              icon={BookOpenCheck}
              title={t('features.on.posted', {
                count: posted,
                formatted: new Intl.NumberFormat(i18n.language).format(posted),
              })}
              text={t('features.on.postedText')}
            />
          </ul>
        ) : null}
        {failure ? <Failure failure={failure} /> : null}
      </div>
    </FormDialog>
  );
}
