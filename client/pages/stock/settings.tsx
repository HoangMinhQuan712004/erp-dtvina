import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftRight,
  Calculator,
  Lock,
  Package,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { CatalogPicker } from '#components/catalog-picker';
import {
  ReadOnlyValue,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
  SwitchSettingRow,
} from '#components/settings-form';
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
import { useAccountingForm, asText } from '../settings/accounting/use-form.js';
import { useGeneralRows } from '../settings/general/rows.js';
import { SETTING_GROUPS } from '../settings/general/groups.js';
import { SettingsModulePage } from '../settings/settings-module-page.js';

import { METHOD_KEY, type MethodDates } from './data.js';
import { MethodChangeDialog } from './method-change-dialog.js';
import { defaultChoices } from './methods.js';
import { useFeatureOff, useHiddenSettings } from '#lib/features';

/** The company's stock columns the form reads and saves with the settings (server `accounting/company`); the first two are read only. */
const COMPANY_FIELDS = [
  'framework',
  'inventoryAccountingMethod',
  'enableItemWiseInventoryAccount',
  'defaultInventoryAccount',
  'defaultInTransitWarehouse',
  'defaultWarehouse',
] as const;

const NONE = '__none__';
const LIST_CLASS =
  'w-auto min-w-(--anchor-width) max-w-[min(24rem,var(--available-width))]';

/** The group each field belongs to, for the save bar's "Đã sửa 2 ô của nhóm Giá vốn". */
const GROUP_OF: Readonly<Record<string, string>> = {
  valuationMethod: 'cost',
  allowNegativeStock: 'cost',
  enableItemWiseInventoryAccount: 'cost',
  defaultInventoryAccount: 'cost',
  stockCountShortageAccount: 'cost',
  stockCountSurplusAccount: 'cost',
  stockFrozenUpto: 'lock',
  stockFrozenUptoDays: 'lock',
  stockAuthRole: 'lock',
  roleAllowedToCreateEditBackDatedTransactions: 'lock',
  validateMaterialTransferWarehouses: 'transfer',
  defaultInTransitWarehouse: 'transfer',
  itemNamingBy: 'items',
  itemGroup: 'items',
  stockUom: 'items',
  defaultWarehouse: 'items',
};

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
      <Lock aria-hidden className='size-3' />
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

/** The two inventory accounting methods as round choices that cannot be picked here: the change is a command from the first day of a year. */
function InventoryChoices({ value }: { readonly value: string }): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='radiogroup'
      aria-label={t('stockUi.settings.inventoryMethod.label')}
      className='flex flex-col gap-2'
    >
      {(['perpetual', 'periodic'] as const).map((method) => {
        const on = method === value;
        return (
          <div
            key={method}
            role='radio'
            aria-checked={on}
            aria-disabled
            data-state={on ? 'checked' : 'unchecked'}
            className={cn(
              'flex items-start gap-2.5 rounded-lg border p-2.5',
              on ? 'border-primary bg-accent' : 'opacity-60',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'mt-0.5 size-4 shrink-0 rounded-full border',
                on ? 'border-[5px] border-primary' : 'border-input',
              )}
            />
            <span className='flex min-w-0 flex-col'>
              <span className='text-sm font-medium'>
                {t(`stockUi.inventoryMethods.${method}.label`)}
              </span>
              <span className='text-xs text-muted-foreground'>
                {t(`stockUi.inventoryMethods.${method}.description`)}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Thiết lập kho (docs/design/kho-ui.md, mục 8; mock `thiet-lap.html?s=form`): the Stock Settings and the stock columns of the company on one
 * settings form, in four groups: Giá vốn, Khoá sổ kho, Chuyển kho, Mặt hàng. Rows are live; the save bar stands after the first change. The two
 * choices a ledger locks (the inventory accounting method, the default valuation method) show a padlock and, for the first, "Đổi từ 01/01/…".
 */
export function StockSettingsPage(): ReactElement {
  const { t } = useTranslation();
  const mayChange = useCan({
    resource: { type: 'settings', id: 'stock.methodChange' },
    action: 'update',
  }).can;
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
  const hiddenSettings = useHiddenSettings('stock');
  const generalRow = useGeneralRows(form, 'stock');
  const changes = useListData<{ data: MethodDates & { hasLedger: boolean } }>(
    'stock/valuation/method-changes',
    {
      scopes: ['stock/method-changes'],
    },
  );
  const [changing, setChanging] = useState(false);
  // What other screens read of these settings is read again after the page is left.
  useEffect(() => () => forgetErpSettings(), []);
  const { current, canUpdate, value, set, error } = form;
  const framework = asText(current?.framework) || 'tt133';
  const inventory = asText(current?.inventoryAccountingMethod) || 'perpetual';
  const periodic = inventory === 'periodic';
  const dates = changes.data?.data;
  const hasLedger = dates?.hasLedger === true;
  const firstDay = dates?.dates[0]?.startDate;
  const begunDay = dates?.dates.find((item) => item.future !== true)?.startDate;
  const pendingValuation = dates?.changes.find(
    (change) => change.scope === 'companyValuation' && change.pending === true,
  );
  const [changingValuation, setChangingValuation] = useState(false);
  const choices = defaultChoices(framework, inventory).filter(
    (method) =>
      !(noAccounting && method === 'Book Rate') &&
      !(noSales && method === 'Retail'),
  );
  const methodItems = [
    { value: NONE, label: t('stockUi.settings.defaultMethod.none') },
    ...choices.map((method) => ({
      value: method,
      label: t(`stockUi.methods.${METHOD_KEY[method] ?? method}.label`),
    })),
  ];
  const methodText = (stored: string): string =>
    stored
      ? t(`stockUi.methods.${METHOD_KEY[stored] ?? stored}.label`)
      : t('stockUi.settings.defaultMethod.none');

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
        : { hint: t(`stockUi.settings.${name}.hint`) })}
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
        <ReadOnlyValue empty={t('stockUi.unset')} />
      ),
    );
  const switchRow = (name: string): ReactElement => (
    <SwitchSettingRow
      key={name}
      id={name}
      controlId={`stock-${name}`}
      label={t(`stockUi.settings.${name}.label`)}
      hint={t(`stockUi.settings.${name}.hint`)}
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
  const warehouseRow = (name: string, icon: LucideIcon): ReactElement =>
    fieldRow(
      name,
      <CatalogPicker
        id={`stock-${name}`}
        label={t(`stockUi.settings.${name}.label`)}
        noun={t('stockUi.settings.warehouseNoun')}
        source='documents/item/options/defaultWarehouse'
        invalid={error(name) !== undefined}
        value={(value(name) as string | null) || null}
        icon={icon}
        tone='teal'
        clearable
        disabled={!canUpdate}
        onChange={(next) => set(name, next)}
      />,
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
                  control={
                    <>
                      <InventoryChoices value={inventory} />
                      {begunDay ? (
                        <LockNote
                          {...(mayChange
                            ? {
                                action: t('stockUi.change.link', {
                                  day: dayText(begunDay),
                                }),
                                onAction: () => setChanging(true),
                              }
                            : {})}
                        >
                          {t('stockUi.settings.inventoryMethod.using', {
                            year: begunDay.slice(0, 4),
                          })}
                        </LockNote>
                      ) : null}
                    </>
                  }
                />
              )}
              {fieldRow(
                'valuationMethod',
                hasLedger ? (
                  <LockedValue id='stock-valuationMethod'>
                    {methodText(asText(current.valuationMethod) || 'FIFO')}
                  </LockedValue>
                ) : canUpdate ? (
                  <Select
                    value={asText(value('valuationMethod')) || NONE}
                    items={methodItems}
                    onValueChange={(next) =>
                      set(
                        'valuationMethod',
                        next && next !== NONE ? String(next) : null,
                      )
                    }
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
                  note: hasLedger ? (
                    <>
                      {pendingValuation ? (
                        <LockNote>
                          {t('stockUi.change.pendingLine', {
                            method: methodText(pendingValuation.toMethod),
                            day: dayText(pendingValuation.effectiveDate),
                          })}
                        </LockNote>
                      ) : null}
                      <LockNote
                        {...(mayChange &&
                        !noAccounting &&
                        firstDay &&
                        !pendingValuation
                          ? {
                              action: t('stockUi.change.link', {
                                day: dayText(firstDay),
                              }),
                              onAction: () => setChangingValuation(true),
                            }
                          : {})}
                      >
                        {t('stockUi.settings.valuationMethod.locked')}
                      </LockNote>
                    </>
                  ) : undefined,
                },
              )}
              {!periodic
                ? fieldRow(
                    'averagePeriod',
                    <LockedValue>
                      {t('stockUi.settings.averagePeriod.month')}
                    </LockedValue>,
                  )
                : null}
              {switchRow('allowNegativeStock')}
              {noAccounting
                ? null
                : switchRow('enableItemWiseInventoryAccount')}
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
              {fieldRow(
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
              {fieldRow(
                'stockAuthRole',
                <RoleField
                  id='stock-stockAuthRole'
                  label={t('stockUi.settings.stockAuthRole.label')}
                  value={asText(value('stockAuthRole'))}
                  disabled={!canUpdate}
                  onChange={(next) => set('stockAuthRole', next || null)}
                />,
                { hint: false },
              )}
              {fieldRow(
                'roleAllowedToCreateEditBackDatedTransactions',
                <RoleField
                  id='stock-roleAllowedToCreateEditBackDatedTransactions'
                  label={t(
                    'stockUi.settings.roleAllowedToCreateEditBackDatedTransactions.label',
                  )}
                  value={asText(
                    value('roleAllowedToCreateEditBackDatedTransactions'),
                  )}
                  disabled={!canUpdate}
                  onChange={(next) =>
                    set(
                      'roleAllowedToCreateEditBackDatedTransactions',
                      next || null,
                    )
                  }
                />,
              )}
            </SettingsGroup>

            <SettingsGroup
              id='stock-transfer'
              tone='blue'
              icon={ArrowLeftRight}
              title={t('stockUi.settings.groups.transfer.title')}
              description={t('stockUi.settings.groups.transfer.description')}
            >
              {switchRow('validateMaterialTransferWarehouses')}
              {warehouseRow('defaultInTransitWarehouse', Warehouse)}
            </SettingsGroup>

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
              {warehouseRow('defaultWarehouse', Warehouse)}
            </SettingsGroup>
          </SettingsLayout>
        ) : null}
      </FormFrame>
      {firstDay ? (
        <MethodChangeDialog
          open={changingValuation}
          onClose={() => setChangingValuation(false)}
          onDone={() => {
            form.request.reload();
            changes.reload();
          }}
          scope='companyValuation'
          subject={asText(current?.companyName)}
          fromValue={asText(current?.valuationMethod) || 'FIFO'}
          choices={choices}
          dates={dates}
        />
      ) : null}
      {begunDay ? (
        <MethodChangeDialog
          open={changing}
          onClose={() => setChanging(false)}
          onDone={() => form.request.reload()}
          scope='company'
          subject={asText(current?.companyName)}
          fromValue={inventory}
          choices={['perpetual', 'periodic']}
          dates={dates}
        />
      ) : null}
    </SettingsModulePage>
  );
}

export default StockSettingsPage;
