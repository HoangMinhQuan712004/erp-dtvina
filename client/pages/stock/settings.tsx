import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftRight,
  Calculator,
  Hash,
  ShieldCheck,
  Hourglass,
  Info,
  Layers,
  Lock,
  Package,
  RefreshCw,
  Warehouse,
} from 'lucide-react';
import { useEffect, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import { PickedValue } from '#components/picked-value';
import {
  ChoiceSettingRow,
  ReadOnlyValue,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
  SwitchSettingRow,
} from '#components/settings-form';
import { TimeInput } from '#components/time-input';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { forgetErpSettings } from '#hooks/use-erp-settings';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { companyBody } from '../settings/accounting/company-body.js';
import { FormFrame } from '../settings/accounting/form-frame.js';
import {
  AccountPicker,
  DateField,
  RoleField,
} from '../settings/accounting/form.js';
import { RoleText } from '../catalogs/maintenance-role.js';
import { useAccountingForm, asText } from '../settings/accounting/use-form.js';
import { useGeneralRows } from '../settings/general/rows.js';
import { SETTING_GROUPS } from '../settings/general/groups.js';
import { SettingsModulePage } from '../settings/settings-module-page.js';

import { METHOD_KEY, numberText, type KindFacts } from './data.js';
import { defaultChoices } from './methods.js';

/** The methods that wait for the close of a period (server `PERIOD_METHODS`). */
const PERIOD_METHOD_NAMES: readonly string[] = [
  'Weighted Average (Period)',
  'Standard Cost',
  'Book Rate',
];
import { useFeatureOff, useHiddenSettings } from '#lib/features';

/** The company's stock columns the form reads and saves with the settings (server `accounting/company`); the first two are read only. */
const COMPANY_FIELDS = [
  'framework',
  'inventoryAccountingMethod',
  'valuationPeriodKind',
  'enableItemWiseInventoryAccount',
  'defaultInventoryAccount',
  'defaultInTransitWarehouse',
  'defaultWarehouse',
] as const;

const LIST_CLASS =
  'w-auto min-w-(--anchor-width) max-w-[min(24rem,var(--available-width))]';

/** The group each field belongs to, for the save bar's "Đã sửa 2 ô của nhóm Giá vốn". */
const GROUP_OF: Readonly<Record<string, string>> = {
  valuationMethod: 'cost',
  valuationPeriodKind: 'cost',
  allowNegativeStock: 'cost',
  enableItemWiseInventoryAccount: 'cost',
  defaultInventoryAccount: 'cost',
  stockCountShortageAccount: 'cost',
  stockCountSurplusAccount: 'cost',
  stockFrozenUpto: 'lock',
  stockFrozenUptoDays: 'lock',
  stockAuthRole: 'lock',
  roleAllowedToCreateEditBackDatedTransactions: 'lock',
  autoReorder: 'reorder',
  reorderTime: 'reorder',
  reorderNotifyRole: 'reorder',
  validateMaterialTransferWarehouses: 'transfer',
  defaultInTransitWarehouse: 'transfer',
  autoCreateBatch: 'lots',
  pickBatchBy: 'expiry',
  batchExpiryAlertDays: 'expiry',
  pickSerialBy: 'serials',
  actionIfQualityInspectionIsNotSubmitted: 'quality',
  actionIfQualityInspectionIsRejected: 'quality',
  allowToMakeQualityInspectionAfterPurchaseOrDelivery: 'quality',
  itemGroup: 'items',
  stockUom: 'items',
  defaultWarehouse: 'items',
};

/** The day after a stored day (`yyyy-mm-dd`): the first day a period can be closed. */
const NEXT_DAY = (end: string): string => {
  const next = new Date(`${end}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

/** A sentence with `<strong>…</strong>` parts (the locale text marks what to stress) as React nodes. */
function richText(text: string): ReactNode {
  return text.split(/(<strong>.*?<\/strong>)/u).map((part, index) =>
    part.startsWith('<strong>') ? (
      <strong key={index} className='font-medium text-foreground'>
        {part.slice(8, -9)}
      </strong>
    ) : (
      part
    ),
  );
}

/** A box that shows its value and a padlock: what the rule keeps from changing here (the mock's `lock` input). */
function LockedValue({
  children,
  id,
}: {
  readonly children: string;
  readonly id?: string;
}): ReactElement {
  return (
    <div
      id={id}
      data-slot='locked-value'
      className='flex min-h-8 items-center gap-2 rounded-md border border-dashed bg-background px-2.5 text-sm pointer-coarse:min-h-11'
    >
      <Lock aria-hidden className='size-3.5 shrink-0 text-muted-foreground' />
      <span className='min-w-0 break-words'>{children}</span>
    </div>
  );
}

/** "Đã có dòng sổ kho. Đổi từ 01/01/2027": a muted line with the one way out as a link under the locked box. */
function LockNote({
  children,
  action,
  onAction,
}: {
  readonly children: string;
  readonly action?: string;
  readonly onAction?: () => void;
}): ReactElement {
  return (
    <span
      data-slot='lock-note'
      className='flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground'
    >
      <span>{children}</span>
      {action && onAction ? (
        <button
          type='button'
          data-slot='lock-link'
          onClick={onAction}
          className='font-medium text-primary inline-flex h-6 items-center underline-offset-2 hover:underline pointer-coarse:min-h-11'
        >
          {action}
        </button>
      ) : null}
    </span>
  );
}

/**
 * Thiết lập kho (docs/design/kho-ui.md, mục 8; mock `thiet-lap.html?s=form`): the Stock Settings and the stock columns of the company on one
 * settings form, in four groups: Giá vốn, Khoá sổ kho, Chuyển kho, Mặt hàng. Rows are live; the save bar stands after the first change. The two
 * choices a ledger locks (the inventory accounting method, the default valuation method) show a padlock and, a short line "Đã có số liệu kho nên không đổi được" (`stockUi.lockedOnce`), and the choices are free before the first ledger row.
 */
export function StockSettingsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const form = useAccountingForm('settings/stock', (draft) => draft, {
    tab: t('generalSettings.stock.tab'),
    groupOf: (field) => {
      const group = GROUP_OF[field];
      return group ? t(`stockUi.settings.groups.${group}.title`) : undefined;
    },
    also: {
      path: 'accounting/company',
      fields: COMPANY_FIELDS,
      body: companyBody,
    },
  });
  const items = SETTING_GROUPS.find((group) => group.key === 'stock')!;
  // Kế toán off: the books keep the perpetual method and pick their accounts themselves (tat-phan-he-kiem-ke 2.9, 2.10).
  const noAccounting = useFeatureOff('accounting');
  const noSales = useFeatureOff('sales');
  const noItemGroups = useFeatureOff('itemGroup');
  const hiddenSettings = useHiddenSettings('stock');
  const generalRow = useGeneralRows(form, 'stock');
  const next = useListData<{ data: { batch: string | null; serialNo: string | null } }>('stock/lots/next', {
    scopes: ['stock/lots'],
  });
  // The ledger locks the valuation choices once it has a row: they are made once at setup (owner decision 18/12/2026).
  const lock = useListData<{
    data: {
      locked: boolean;
      periodKindLocked?: boolean;
      periodItems?: boolean;
      periodFacts?: KindFacts;
    };
  }>(
    'stock/valuation/method-lock',
    { scopes: ['stock/ledger'] },
  );
  // What other screens read of these settings is read again after the page is left.
  useEffect(() => () => forgetErpSettings(), []);
  const { current, canUpdate, value, set, error } = form;
  const framework = asText(current?.framework) || 'tt133';
  const inventory = asText(value('inventoryAccountingMethod')) || 'perpetual';
  // "Chốt giá theo kỳ" off: counting stock at the end of the period and the methods that wait for its close are not offered.
  const noPeriod = useFeatureOff('periodValuation');
  const inventoryItems = (['perpetual', 'periodic'] as const)
    .filter((method) => !noPeriod || method === 'perpetual')
    .map((method) => ({
      value: method,
      label: t(`stockUi.inventoryMethods.${method}.label`),
    }));
  const periodic = inventory === 'periodic';
  const hasLedger = lock.data?.data.locked === true;
  // The period of the average price locks with the first close; it is asked only of a company that has something it applies to (Loại công ty, đợt 3).
  const periodKind = (asText(value('valuationPeriodKind')) || 'month') as
    | 'month'
    | 'quarter'
    | 'year';
  const kindLocked = lock.data?.data.periodKindLocked === true;
  const showKind =
    lock.data?.data.periodItems === true || kindLocked || periodKind !== 'month';
  // What each choice means for this company's own figures, from the server's `periodFacts`.
  const facts = lock.data?.data.periodFacts;
  const kindLine = (kind: 'month' | 'quarter' | 'year'): ReactNode => {
    const fallback = t(`stockUi.settings.valuationPeriodKind.${kind}.line`);
    const fact = facts?.kinds[kind];
    if (!fact) return fallback;
    const day = dayText(NEXT_DAY(fact.current.endDate));
    const key = (name: string): string =>
      `stockUi.settings.valuationPeriodKind.facts.${name}`;
    if (kind === 'month') {
      const ended = fact.ended.slice(-2);
      if (ended.length === 0)
        return t(key('monthGoing'), {
          period: t('stockUi.period.namesCap.month', {
            n: Number(fact.current.period.slice(5)),
          }),
          day,
        });
      const names = ended.map((period, index) =>
        index === ended.length - 1
          ? t('stockUi.period.namesYear.month', {
              n: Number(period.slice(5)),
              year: period.slice(0, 4),
            })
          : t('stockUi.period.names.month', { n: Number(period.slice(5)) }),
      );
      const list = new Intl.ListFormat(i18n.language, {
        type: 'conjunction',
      }).format(names);
      return richText(
        t(key('monthEnded'), {
          list: list.charAt(0).toUpperCase() + list.slice(1),
        }),
      );
    }
    const period = t(`stockUi.period.namesYear.${kind}`, {
      n: kind === 'quarter' ? fact.current.period.slice(-1) : fact.current.period,
      year: fact.current.period.slice(0, 4),
    });
    const months: number[] = [];
    for (
      let at = Number(fact.current.startDate.slice(5, 7));
      at <= Number(fact.current.endDate.slice(5, 7)) && months.length < 3;
      at += 1
    )
      months.push(at);
    return t(key(kind), {
      period: period.charAt(0).toUpperCase() + period.slice(1),
      day,
      months: months.join(', '),
    });
  };
  const kindInfo =
    facts && facts.items > 0 ? (
      <span
        data-slot='period-kind-info'
        className='flex items-start gap-1.5 text-xs text-muted-foreground'
      >
        <Info className='mt-0.5 size-3.5 shrink-0' aria-hidden />
        <span>
          {t('stockUi.settings.valuationPeriodKind.info', {
            items: numberText(facts.items, i18n.language),
          })}
          {facts.provisionalRows > 0 && facts.provisionalSince
            ? ` ${t('stockUi.settings.valuationPeriodKind.infoRows', {
                rows: numberText(facts.provisionalRows, i18n.language),
                since: dayText(facts.provisionalSince),
              })}`
            : ''}
        </span>
      </span>
    ) : undefined;
  const choices = defaultChoices(framework, inventory).filter(
    (method) =>
      !(noAccounting && method === 'Book Rate') &&
      !(noSales && method === 'Retail') &&
      !(noPeriod && PERIOD_METHOD_NAMES.includes(method)),
  );
  const methodItems = choices.map((method) => ({
    value: method,
    label: t(`stockUi.methods.${METHOD_KEY[method] ?? method}.label`),
  }));
  // Nothing stored means FIFO to the ledger (server/stock/context.ts), so the screen says so.
  const methodText = (stored: string): string => {
    const method = stored || 'FIFO';
    return t(`stockUi.methods.${METHOD_KEY[method] ?? method}.label`);
  };

  const fieldRow = (
    name: string,
    control: ReactElement,
    extra: { readonly hint?: boolean; readonly note?: ReactElement } = {},
  ): ReactElement => (
    <SettingRow
      key={name}
      id={name}
      controlId={`stock-${name}`}
      label={t(`stockUi.settings.${name}.label`)}
      {...(extra.hint === false
        ? {}
        : {
            hint:
              name === 'stockFrozenUpto' && periodKind !== 'month' && showKind
                ? `${t(`stockUi.settings.${name}.hint`)} ${t(
                    'stockUi.settings.valuationPeriodKind.freezeKindNote',
                  )}`
                : t(`stockUi.settings.${name}.hint`),
          })}
      changed={form.changed(name)}
      error={error(name)}
      {...(extra.note ? { note: extra.note } : {})}
      control={control}
    />
  );
  const accountRow = (
    name: string,
    filter: {
      readonly accountType?: readonly string[];
      readonly rootType?: readonly string[];
    },
    extra?: { readonly hint: false },
  ): ReactElement =>
    fieldRow(
      name,
      canUpdate ? (
        <AccountPicker
          id={`stock-${name}`}
          kind='account'
          label={t(`stockUi.settings.${name}.label`)}
          value={(value(name) as string | null) || null}
          invalid={error(name) !== undefined}
          filter={filter}
          onChange={(next) => set(name, next)}
        />
      ) : (
        <PickedValue
          source='accounting/options/account'
          value={asText(value(name))}
          empty={t('stockUi.unset')}
        />
      ),
      extra,
    );
  const switchRow = (name: string, hint = true): ReactElement => (
    <SwitchSettingRow
      key={name}
      id={name}
      controlId={`stock-${name}`}
      label={t(`stockUi.settings.${name}.label`)}
      {...(hint ? { hint: t(`stockUi.settings.${name}.hint`) } : {})}
      checked={value(name) === true}
      readOnly={!canUpdate}
      changed={form.changed(name)}
      previous={t(
        current?.[name] === true ? 'generalSettings.on' : 'generalSettings.off',
      )}
      error={error(name)}
      onChange={(next) => set(name, next)}
    />
  );
  /** K57b: the number the next lot or serial gets, read from the numbering page, with the way to change its pattern (no box of its own). */
  const nextNumber = (type: 'batch' | 'serialNo'): ReactElement => (
    <p className='px-5 pb-3 text-xs leading-snug text-muted-foreground' data-slot={`stock-next-${type}`}>
      {next.data?.data[type] ? `${t(`stockUi.settings.next.${type}`, { number: next.data.data[type] })}. ` : ''}
      <Link to={`/settings/numbering?type=${type}`} className='text-primary underline-offset-4 hover:underline'>
        {t('stockUi.settings.next.change')}
      </Link>
    </p>
  );
  /** K57b: two choices side by side, each with its sentence. */
  const pickRow = (name: string, options: readonly string[]): ReactElement => (
    <ChoiceSettingRow<string>
      key={name}
      id={name}
      controlId={`stock-${name}`}
      label={t(`stockUi.settings.${name}.label`)}
      hint={t(`stockUi.settings.${name}.hint`)}
      value={asText(value(name)) || options[0]}
      readOnly={!canUpdate}
      changed={form.changed(name)}
      error={error(name)}
      onChange={(next) => set(name, next)}
      choices={options.map((option) => ({
        value: option,
        label: t(`stockUi.settings.${name}.options.${option}.label`),
        description: t(`stockUi.settings.${name}.options.${option}.description`),
      }))}
    />
  );
  const warehouseRow = (
    name: string,
    extra?: { readonly hint: false },
  ): ReactElement =>
    fieldRow(
      name,
      canUpdate ? (
        <CatalogPicker
          id={`stock-${name}`}
          label={t(`stockUi.settings.${name}.label`)}
          noun={t('stockUi.settings.warehouseNoun')}
          source='documents/item/options/defaultWarehouse'
          invalid={error(name) !== undefined}
          value={(value(name) as string | null) || null}
          icon={Warehouse}
          tone='teal'
          clearable
          onChange={(next) => set(name, next)}
        />
      ) : (
        <PickedValue
          source='documents/item/options/defaultWarehouse'
          value={asText(value(name))}
          empty={t('stockUi.unset')}
        />
      ),
      extra,
    );
  const roleRow = (
    name: string,
    extra?: { readonly hint: false },
  ): ReactElement =>
    fieldRow(
      name,
      canUpdate ? (
        <RoleField
          id={`stock-${name}`}
          label={t(`stockUi.settings.${name}.label`)}
          value={asText(value(name))}
          onChange={(next) => set(name, next || null)}
        />
      ) : (
        <ReadOnlyValue empty={t('stockUi.unset')}>
          {asText(value(name)) ? (
            <RoleText value={asText(value(name))} />
          ) : undefined}
        </ReadOnlyValue>
      ),
      extra,
    );

  return (
    <SettingsModulePage
      layout='form'
      title={t('generalSettings.stock.title')}
      description={t('stockUi.settings.description')}
    >
      <FormFrame form={form}>
        {current ? (
          <SettingsLayout>
            <SettingsGroup
              id='stock-cost'
              tone='orange'
              icon={Calculator}
              title={t('stockUi.settings.groups.cost.title')}
              description={t(
                noAccounting
                  ? 'stockUi.settings.groups.cost.descriptionPlain'
                  : 'stockUi.settings.groups.cost.description',
              )}
            >
              {noAccounting ? null : (
                <SettingRow
                  id='inventoryAccountingMethod'
                  controlId='stock-inventoryMethod'
                  label={t('stockUi.settings.inventoryMethod.label')}
                  hint={t('stockUi.settings.inventoryMethod.hint')}
                  changed={form.changed('inventoryAccountingMethod')}
                  error={error('inventoryAccountingMethod')}
                  control={
                    <div className='flex flex-col gap-1.5'>
                      {hasLedger && canUpdate ? (
                        <LockedValue id='stock-inventoryMethod'>
                          {t(`stockUi.inventoryMethods.${inventory}.label`)}
                        </LockedValue>
                      ) : canUpdate ? (
                        <Select
                          value={inventory}
                          items={inventoryItems}
                          onValueChange={(next) => {
                            if (next)
                              set('inventoryAccountingMethod', String(next));
                          }}
                        >
                          <SelectTrigger
                            id='stock-inventoryMethod'
                            aria-label={t(
                              'stockUi.settings.inventoryMethod.label',
                            )}
                            className='w-full pointer-coarse:min-h-11'
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent
                            alignItemWithTrigger={false}
                            className={LIST_CLASS}
                          >
                            {inventoryItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <ReadOnlyValue>
                          {t(`stockUi.inventoryMethods.${inventory}.label`)}
                        </ReadOnlyValue>
                      )}
                      {hasLedger ? (
                        <LockNote>{t('stockUi.lockedOnce')}</LockNote>
                      ) : null}
                    </div>
                  }
                />
              )}
              {fieldRow(
                'valuationMethod',
                hasLedger && canUpdate ? (
                  <LockedValue id='stock-valuationMethod'>
                    {methodText(asText(current.valuationMethod))}
                  </LockedValue>
                ) : canUpdate ? (
                  <Select
                    value={asText(value('valuationMethod')) || 'FIFO'}
                    items={methodItems}
                    onValueChange={(next) => {
                      if (next) set('valuationMethod', String(next));
                    }}
                  >
                    <SelectTrigger
                      id='stock-valuationMethod'
                      aria-label={t('stockUi.settings.valuationMethod.label')}
                      className='w-full pointer-coarse:min-h-11'
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent
                      alignItemWithTrigger={false}
                      className={LIST_CLASS}
                    >
                      {methodItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <ReadOnlyValue>
                    {methodText(asText(current.valuationMethod))}
                  </ReadOnlyValue>
                ),
                {
                  hint: false,
                  note: hasLedger ? (
                    <LockNote>{t('stockUi.lockedOnce')}</LockNote>
                  ) : undefined,
                },
              )}
              {showKind && kindLocked ? (
                <SettingRow
                  id='valuationPeriodKind'
                  controlId='stock-valuationPeriodKind'
                  label={t('stockUi.settings.valuationPeriodKind.label')}
                  hint={t('stockUi.settings.valuationPeriodKind.hintLocked')}
                  control={
                    <div className='flex flex-col gap-1.5'>
                      {canUpdate ? (
                        <LockedValue id='stock-valuationPeriodKind'>
                          {t(`stockUi.settings.valuationPeriodKind.${periodKind}.label`)}
                        </LockedValue>
                      ) : (
                        <ReadOnlyValue>
                          {t(`stockUi.settings.valuationPeriodKind.${periodKind}.label`)}
                        </ReadOnlyValue>
                      )}
                      <LockNote>
                        {t('stockUi.settings.valuationPeriodKind.locked')}
                      </LockNote>
                    </div>
                  }
                />
              ) : showKind ? (
                <ChoiceSettingRow<'month' | 'quarter' | 'year'>
                  id='valuationPeriodKind'
                  controlId='stock-valuationPeriodKind'
                  label={t('stockUi.settings.valuationPeriodKind.label')}
                  hint={t('stockUi.settings.valuationPeriodKind.hint')}
                  {...(kindInfo ? { note: kindInfo } : {})}
                  value={periodKind}
                  readOnly={!canUpdate}
                  changed={form.changed('valuationPeriodKind')}
                  error={error('valuationPeriodKind')}
                  onChange={(next) => set('valuationPeriodKind', next)}
                  choices={(['month', 'quarter', 'year'] as const).map(
                    (kind) => ({
                      value: kind,
                      label: t(`stockUi.settings.valuationPeriodKind.${kind}.label`),
                      description: kindLine(kind),
                    }),
                  )}
                />
              ) : null}
              {switchRow('allowNegativeStock')}
              {noAccounting || noItemGroups
                ? null
                : switchRow('enableItemWiseInventoryAccount', false)}
              {noAccounting
                ? null
                : accountRow('defaultInventoryAccount', {
                    accountType: ['stock'],
                  })}
              {!periodic && !noAccounting
                ? accountRow('stockCountShortageAccount', {
                    rootType: ['asset'],
                  })
                : null}
              {!periodic && !noAccounting
                ? accountRow('stockCountSurplusAccount', {
                    rootType: ['liability'],
                  })
                : null}
            </SettingsGroup>

            <SettingsGroup
              id='stock-lock'
              tone='violet'
              icon={Lock}
              title={t('stockUi.settings.groups.lock.title')}
              description={t('stockUi.settings.groups.lock.description')}
            >
              {fieldRow(
                'stockFrozenUpto',
                canUpdate ? (
                  <DateField
                    id='stock-stockFrozenUpto'
                    label={t('stockUi.settings.stockFrozenUpto.label')}
                    value={asText(value('stockFrozenUpto'))}
                    onChange={(next) => set('stockFrozenUpto', next || null)}
                  />
                ) : (
                  <ReadOnlyValue empty={t('stockUi.unset')}>
                    {dayText(asText(current.stockFrozenUpto))}
                  </ReadOnlyValue>
                ),
              )}
              {hiddenSettings.has('stockFrozenUptoDays') ? null : fieldRow(
                'stockFrozenUptoDays',
                canUpdate ? (
                  <Input
                    id='stock-stockFrozenUptoDays'
                    inputMode='numeric'
                    className='max-w-40 text-right pointer-coarse:min-h-11'
                    placeholder={t(
                      'stockUi.settings.stockFrozenUptoDays.placeholder',
                    )}
                    aria-label={t('stockUi.settings.stockFrozenUptoDays.label')}
                    value={asText(value('stockFrozenUptoDays'))}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/gu, '');
                      set(
                        'stockFrozenUptoDays',
                        digits === '' ? null : Number(digits),
                      );
                    }}
                  />
                ) : (
                  <ReadOnlyValue
                    empty={t(
                      'stockUi.settings.stockFrozenUptoDays.placeholder',
                    )}
                  >
                    {asText(current.stockFrozenUptoDays)}
                  </ReadOnlyValue>
                ),
              )}
              {hiddenSettings.has('stockAuthRole')
                ? null
                : roleRow('stockAuthRole', { hint: false })}
              {hiddenSettings.has('roleAllowedToCreateEditBackDatedTransactions')
                ? null
                : roleRow('roleAllowedToCreateEditBackDatedTransactions')}
            </SettingsGroup>

            {/* "Yêu cầu vật tư" off: the server hides the three settings and the group goes with them. */}
            {hiddenSettings.has('autoReorder') ? null : (
              <SettingsGroup
                id='stock-reorder'
                tone='amber'
                icon={RefreshCw}
                title={t('stockUi.settings.groups.reorder.title')}
                description={t('stockUi.settings.groups.reorder.description')}
              >
                {switchRow('autoReorder')}
                {value('autoReorder') === true &&
                !hiddenSettings.has('reorderTime')
                  ? fieldRow(
                      'reorderTime',
                      canUpdate ? (
                        <TimeInput
                          label={t('stockUi.settings.reorderTime.label')}
                          value={asText(value('reorderTime')) || '06:00'}
                          onChange={(next) => set('reorderTime', next)}
                        />
                      ) : (
                        <ReadOnlyValue>
                          {asText(current.reorderTime)}
                        </ReadOnlyValue>
                      ),
                    )
                  : null}
                {value('autoReorder') === true &&
                !hiddenSettings.has('reorderNotifyRole')
                  ? roleRow('reorderNotifyRole')
                  : null}
              </SettingsGroup>
            )}

            <SettingsGroup
              id='stock-transfer'
              tone='blue'
              icon={ArrowLeftRight}
              title={t('stockUi.settings.groups.transfer.title')}
              description={t('stockUi.settings.groups.transfer.description')}
            >
              {hiddenSettings.has('validateMaterialTransferWarehouses')
                ? null
                : switchRow('validateMaterialTransferWarehouses')}
              {warehouseRow('defaultInTransitWarehouse')}
            </SettingsGroup>

            {/* K57b (cong-tac.html, `thiet-lap` and `thiet-lap-tat`): the lot is the core of Kho; expiry and serials come with their switches. */}
            <SettingsGroup
              id='stock-lots'
              tone='amber'
              icon={Layers}
              title={t('stockUi.settings.groups.lots.title')}
              description={t('stockUi.settings.groups.lots.description')}
            >
              {switchRow('autoCreateBatch')}
              {nextNumber('batch')}
            </SettingsGroup>

            {hiddenSettings.has('batchExpiryAlertDays') ? null : (
              <SettingsGroup
                id='stock-expiry'
                tone='orange'
                icon={Hourglass}
                title={t('stockUi.settings.groups.expiry.title')}
                description={t('stockUi.settings.groups.expiry.description')}
              >
                {hiddenSettings.has('pickBatchBy')
                  ? null
                  : pickRow('pickBatchBy', ['expiry', 'fifo'])}
                {fieldRow(
                  'batchExpiryAlertDays',
                  canUpdate ? (
                    <div className='flex items-center gap-2'>
                      <Input
                        id='stock-batchExpiryAlertDays'
                        inputMode='numeric'
                        className='max-w-24 text-right pointer-coarse:min-h-11'
                        aria-label={t('stockUi.settings.batchExpiryAlertDays.label')}
                        value={asText(value('batchExpiryAlertDays'))}
                        onChange={(event) => {
                          const digits = event.target.value.replace(/\D/gu, '');
                          set('batchExpiryAlertDays', digits === '' ? null : Number(digits));
                        }}
                      />
                      <span className='text-sm text-muted-foreground'>
                        {t('stockUi.settings.batchExpiryAlertDays.unit')}
                      </span>
                    </div>
                  ) : (
                    <ReadOnlyValue>
                      {t('stockUi.settings.batchExpiryAlertDays.shown', { count: Number(current.batchExpiryAlertDays) })}
                    </ReadOnlyValue>
                  ),
                )}
              </SettingsGroup>
            )}

            {hiddenSettings.has('pickSerialBy') ? null : (
              <SettingsGroup
                id='stock-serials'
                tone='blue'
                icon={Hash}
                title={t('stockUi.settings.groups.serials.title')}
                description={t('stockUi.settings.groups.serials.description')}
              >
                {pickRow('pickSerialBy', ['fifo', 'none'])}
                {nextNumber('serialNo')}
              </SettingsGroup>
            )}

            {hiddenSettings.has('actionIfQualityInspectionIsNotSubmitted') ? null : (
              <SettingsGroup
                id='stock-quality'
                tone='green'
                icon={ShieldCheck}
                title={t('stockUi.settings.groups.quality.title')}
                description={t('stockUi.settings.groups.quality.description')}
              >
                {pickRow('actionIfQualityInspectionIsNotSubmitted', ['Stop', 'Warn'])}
                {pickRow('actionIfQualityInspectionIsRejected', ['Stop', 'Warn'])}
                {switchRow('allowToMakeQualityInspectionAfterPurchaseOrDelivery')}
              </SettingsGroup>
            )}

            {/* Serial numbers alone off is how a project that does not have them looks: no word of them here. */}
            {hiddenSettings.has('batchExpiryAlertDays') ? (
              <p className='rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground' data-slot='stock-settings-off-note'>
                {t(
                  hiddenSettings.has('pickSerialBy')
                    ? 'stockUi.settings.offNote.before'
                    : 'stockUi.settings.offNote.beforeBatch',
                )}{' '}
                <Link className='font-medium text-primary underline-offset-2 hover:underline' to='/settings/features'>
                  {t('stockUi.settings.offNote.link')}
                </Link>
                {t('stockUi.settings.offNote.after')}
              </p>
            ) : null}

            <SettingsGroup
              id='stock-items'
              tone='green'
              icon={Package}
              title={t('stockUi.settings.groups.items.title')}
              description={t('stockUi.settings.groups.items.description')}
            >
              {items.rows
                .filter((row) => !hiddenSettings.has(row.name))
                .map((row) => generalRow(row))}
              {warehouseRow('defaultWarehouse', { hint: false })}
            </SettingsGroup>
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}

export default StockSettingsPage;
