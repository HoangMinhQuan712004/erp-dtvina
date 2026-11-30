import { useTranslation } from '@nocobase/i18n/client';
import { X } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import {
  ChoiceSettingRow,
  GroupIndex,
  ReadOnlyValue,
  RevealRows,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
  SwitchSettingRow,
  type GroupIndexItem,
} from '#components/settings-form';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';

import { useRoles, useTitle } from '../permissions/data.js';
import { ageingRangeIsValid } from './ageing.js';
import { useExplain } from './explain.js';
import { SETTINGS_GROUPS, type FieldGroup } from './fields.js';
import { RoleField } from './form.js';
import { RepostTypesRow } from './repost-types-row.js';
import { FormFrame } from './form-frame.js';
import { AccountingSettingsPage } from './frame.js';
import { keyExists, settingsHint, settingsLabel } from './row-text.js';
import { asText, useAccountingForm } from './use-form.js';

const TAX_ITEM = 'addTaxesFromItemTaxTemplate';
const TAX_CHARGES = 'addTaxesFromTaxesAndChargesTemplate';
type TaxSource = 'item' | 'charges' | 'none';

/** The two flags of the tax row as the one choice they stand for (both on cannot be: the server refuses it). */
const taxSourceOf = (item: unknown, charges: unknown): TaxSource =>
  item === true ? 'item' : charges === true ? 'charges' : 'none';

const SWITCHES = new Set([
  'checkSupplierInvoiceUniqueness',
  'unlinkPaymentOnCancellationOfInvoice',
  'confirmBeforeResettingPostingDate',
  'enableDiscountsAndMargin',
  'enableDiscountAccounting',
  'previewMode',
  'roundRowWiseTax',
  'bookTaxDiscountLoss',
  'enableOverdueBillingThreshold',
  'showBalanceInCoa',
  'mergeSimilarAccountHeads',
  'ignoreIsOpeningCheckForReporting',
  'enableImmutableLedger',
  'ignoreAccountClosingBalance',
  'enableAccountingDimensions',
  'disableIncludeDimensions',
  'autoReconcilePayments',
  'enablePartyMatching',
  'enableFuzzyMatching',
  'automaticallyRunRulesOnUnreconciledTransactions',
  'subscriptionCancelAfterGrace',
  'subscriptionProrate',
  'allowStale',
  'allowMultiCurrencyInvoicesAgainstSinglePartyAccount',
  'automaticallyProcessDeferredAccountingEntry',
  'bookDeferredEntriesViaJournalEntry',
  'submitJournalEntries',
  'bookAssetDepreciationEntryAutomatically',
  'calculateDeprUsingTotalDays',
]);
const ROLES = new Set([
  'creditController',
  'roleAllowedToBypassOverdueBilling',
  'roleToNotifyOnDepreciationFailure',
]);
/** The rows that are a whole number with a unit word after the box: the characters of a remark, the seconds a closing day may run. */
const REMARKS = new Map([
  ['generalLedgerRemarksLength', 'remarksUnit'],
  ['receivablePayableRemarksLength', 'remarksUnit'],
  ['pcvJobTimeout', 'secondsUnit'],
  ['autoReconciliationJobTrigger', 'minutesUnit'],
  ['reconciliationQueueSize', 'queueUnit'],
  ['transferMatchDays', 'daysUnit'],
  ['subscriptionGracePeriod', 'daysUnit'],
  ['staleDays', 'daysUnit'],
]);
/** The tone of an ageing chip, from the youngest debt to the oldest: green to rose. */
const AGE_TONES = [
  'bg-tone-green-surface text-tone-green-foreground',
  'bg-tone-lime-surface text-tone-lime-foreground',
  'bg-tone-amber-surface text-tone-amber-foreground',
  'bg-tone-orange-surface text-tone-orange-foreground',
  'bg-tone-rose-surface text-tone-rose-foreground',
] as const;

/** The first limit that is not a whole number above zero or not larger than the one before (1-based), else 0. */
function firstBadLimit(parts: readonly string[]): number {
  let before = 0;
  for (const [index, part] of parts.entries()) {
    const n = /^[1-9]\d{0,5}$/u.test(part.trim()) ? Number(part) : NaN;
    if (!(n > before)) return index + 1;
    before = n;
  }
  return 0;
}

/**
 * The ageing limits as small number boxes with a "+ Mốc" button and a row of chips that previews the ranges they make;
 * what is saved is the old text, "30, 60, 90, 120".
 */
function AgeingRow({
  value,
  saved,
  disabled,
  changed,
  error,
  touched,
  onTouch,
  onChange,
  explain,
}: {
  readonly value: string;
  readonly saved: string;
  readonly disabled: boolean;
  readonly changed: boolean;
  readonly error: string | undefined;
  readonly touched: boolean;
  readonly onTouch: () => void;
  readonly onChange: (next: string) => void;
  readonly explain: ReturnType<ReturnType<typeof useExplain>>;
}): ReactElement {
  const { t } = useTranslation();
  const parts =
    value === '' ? [''] : value.split(',').map((part) => part.trim());
  const bad = firstBadLimit(parts);
  const shown =
    error ??
    (touched && bad
      ? parts.every((part) => part === '')
        ? t('accounting.settings.ageing.empty')
        : t('accounting.settings.ageing.invalid', { n: bad })
      : undefined);
  const boxesRef = useRef<(HTMLInputElement | null)[]>([]);
  const label = settingsLabel(t, keyExists(t), 'defaultAgeingRange');
  const write = (next: readonly string[]) => onChange(next.join(', '));
  const numbers = parts.map(Number);
  const valid = bad === 0;
  const chips = valid
    ? [
        ...numbers.map((to, index) =>
          index === 0
            ? t('accounting.settings.ageing.first', { to })
            : t('accounting.settings.ageing.between', {
                from: (numbers[index - 1] ?? 0) + 1,
                to,
              }),
        ),
        t('accounting.settings.ageing.over', { from: numbers.at(-1) }),
      ]
    : [];
  return (
    <SettingRow
      id='defaultAgeingRange'
      controlId='settings-ageing-1'
      label={label}
      hint={settingsHint(t, 'defaultAgeingRange')}
      changed={changed}
      previous={saved}
      error={shown}
      {...(explain ? { explain } : {})}
      control={
        disabled ? (
          <ReadOnlyValue>{saved}</ReadOnlyValue>
        ) : (
          <div className='flex flex-col gap-2'>
            <div
              role='group'
              aria-label={label}
              className='flex flex-wrap items-center gap-2'
            >
              {parts.map((part, index) => (
                <span
                  // The boxes are positional: a limit has no identity of its own.
                  // eslint-disable-next-line @eslint-react/no-array-index-key
                  key={index}
                  className='flex items-center gap-1'
                >
                  <input
                    id={`settings-ageing-${index + 1}`}
                    ref={(element) => {
                      boxesRef.current[index] = element;
                    }}
                    inputMode='numeric'
                    autoComplete='off'
                    aria-label={t('accounting.settings.ageing.mark', {
                      n: index + 1,
                    })}
                    aria-invalid={shown && bad === index + 1 ? true : undefined}
                    value={part}
                    className='h-8 w-16 min-w-0 rounded-lg border border-input bg-transparent px-2 text-center text-sm tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 pointer-coarse:h-11 pointer-coarse:w-[4.5rem] dark:bg-input/30'
                    onBlur={onTouch}
                    onChange={(event) => {
                      const next = [...parts];
                      next[index] = event.target.value.replace(/\D/gu, '');
                      write(next);
                    }}
                  />
                  {parts.length > 1 ? (
                    <button
                      type='button'
                      aria-label={t('accounting.settings.ageing.remove', {
                        n: index + 1,
                      })}
                      className='inline-flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11'
                      onClick={() =>
                        write(parts.filter((_, at) => at !== index))
                      }
                    >
                      <X aria-hidden className='size-3.5' />
                    </button>
                  ) : null}
                </span>
              ))}
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='pointer-coarse:h-11'
                onClick={() => {
                  const last = Number(parts.at(-1));
                  write([...parts, String(last > 0 ? last + 30 : 30)]);
                  requestAnimationFrame(() =>
                    boxesRef.current[parts.length]?.focus(),
                  );
                }}
              >
                {t('accounting.settings.ageing.add')}
              </Button>
            </div>
            {chips.length ? (
              <ul
                data-slot='ageing-preview'
                className='flex flex-wrap gap-1.5'
                aria-hidden
              >
                {chips.map((chip, index) => (
                  <li
                    key={chip}
                    className={cn(
                      'rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                      AGE_TONES[
                        Math.min(
                          AGE_TONES.length - 1,
                          Math.round(
                            (index / Math.max(chips.length - 1, 1)) *
                              (AGE_TONES.length - 1),
                          ),
                        )
                      ],
                    )}
                  >
                    {chip}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )
      }
    />
  );
}

/** System settings → Kế toán → Thiết lập (Accounts Settings, stage 1; docs/design/accounting-ui.md, "Tab Thiết lập"). */
export default function AccountingAccountsSettingsPage(): ReactElement {
  const { t } = useTranslation();
  const exists = keyExists(t);
  const groupTitle = (group: FieldGroup) =>
    t(`accounting.settings.groups.${group.id}`);
  const groupOf = (field: string) => {
    const row =
      field === TAX_ITEM || field === TAX_CHARGES ? 'taxSource' : field;
    const group = SETTINGS_GROUPS.find((item) => item.rows.includes(row));
    return group ? groupTitle(group) : undefined;
  };
  const form = useAccountingForm(
    'accounting/settings',
    (draft) => {
      const json: Record<string, unknown> = {};
      for (const [name, next] of Object.entries(draft)) {
        if (REMARKS.has(name)) json[name] = Number(next || 0);
        else json[name] = next === '' ? null : next;
      }
      return json;
    },
    { tab: t('accounting.settings.tab'), groupOf },
  );
  const { current, canUpdate, value, set, error } = form;
  const explainOf = useExplain();
  const roles = useRoles().data?.data;
  const roleTitle = useTitle();
  const showRole = (raw: unknown): string => {
    const key = asText(raw);
    if (!key) return t('accounting.common.none');
    const found = roles?.find((role) => role.key === key);
    return found ? roleTitle(found.title, found.key) : key;
  };
  const [ageingTouched, setAgeingTouched] = useState(false);
  // Turning the immutable ledger on asks first (decision 6 of gd2-so-ky-chieu.md): it changes how every later cancel reads in the ledger.
  const [asking, setAsking] = useState(false);
  const answerRef = useRef<((go: boolean) => void) | undefined>(undefined);
  const turningOnImmutable =
    value('enableImmutableLedger') === true &&
    current?.enableImmutableLedger !== true;
  const confirm = (): Promise<boolean> => {
    if (!turningOnImmutable) return Promise.resolve(true);
    return new Promise((resolve) => {
      answerRef.current = (go) => {
        answerRef.current = undefined;
        setAsking(false);
        resolve(go);
      };
      setAsking(true);
    });
  };

  const ageing = asText(value('defaultAgeingRange'));
  const ageingBad = ageing === '' || !ageingRangeIsValid(ageing);
  const label = (name: string) => settingsLabel(t, exists, name);
  const yesNo = (flag: unknown) =>
    flag === true ? t('settingsForm.yes') : t('settingsForm.no');
  const explainProps = (name: string) => {
    const explain = explainOf(name);
    return explain ? { explain } : {};
  };

  const rowFor = (name: string): ReactElement | null => {
    if (SWITCHES.has(name))
      return (
        <SwitchSettingRow
          key={name}
          id={name}
          controlId={`settings-${name}`}
          label={label(name)}
          hint={settingsHint(t, name)}
          checked={value(name) === true}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={yesNo(current?.[name])}
          error={error(name)}
          {...explainProps(name)}
          onChange={(next) => set(name, next)}
        />
      );
    if (name === 'taxSource') {
      const choice = taxSourceOf(value(TAX_ITEM), value(TAX_CHARGES));
      const was = taxSourceOf(current?.[TAX_ITEM], current?.[TAX_CHARGES]);
      return (
        <ChoiceSettingRow<TaxSource>
          key={name}
          id={name}
          controlId='settings-taxSource'
          label={label(name)}
          hint={settingsHint(t, name)}
          value={choice}
          readOnly={!canUpdate}
          changed={form.changed(TAX_ITEM) || form.changed(TAX_CHARGES)}
          previous={t(`accounting.settings.taxSource.${was}.label`)}
          error={error(TAX_ITEM) ?? error(TAX_CHARGES)}
          {...explainProps(name)}
          choices={(['item', 'charges', 'none'] as const).map((key) => ({
            value: key,
            label: t(`accounting.settings.taxSource.${key}.label`),
            description: t(`accounting.settings.taxSource.${key}.description`),
          }))}
          onChange={(next) => {
            set(TAX_ITEM, next === 'item');
            set(TAX_CHARGES, next === 'charges');
          }}
        />
      );
    }
    if (name === 'roundingMethod') {
      const current_ = asText(value(name)) || 'bankers';
      return (
        <ChoiceSettingRow<'bankers' | 'commercial'>
          key={name}
          id={name}
          controlId='settings-roundingMethod'
          label={label(name)}
          hint={settingsHint(t, name)}
          value={current_ === 'commercial' ? 'commercial' : 'bankers'}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={t(
            `accounting.settings.roundingMethod.${asText(current?.[name]) === 'commercial' ? 'commercial' : 'bankers'}.label`,
          )}
          error={error(name)}
          {...explainProps(name)}
          choices={(['bankers', 'commercial'] as const).map((key) => ({
            value: key,
            label: t(`accounting.settings.roundingMethod.${key}.label`),
            description: t(
              `accounting.settings.roundingMethod.${key}.description`,
            ),
          }))}
          onChange={(next) => set(name, next)}
        />
      );
    }
    if (name === 'bookDeferredEntriesBasedOn') {
      const keys = ['days', 'months'] as const;
      const picked = keys.find((key) => key === asText(value(name))) ?? 'days';
      const was = keys.find((key) => key === asText(current?.[name]));
      return (
        <ChoiceSettingRow<(typeof keys)[number]>
          key={name}
          id={name}
          controlId='settings-bookDeferredEntriesBasedOn'
          label={label(name)}
          hint={settingsHint(t, name)}
          value={picked}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          {...(was
            ? { previous: t(`accounting.settings.deferredBasis.${was}.label`) }
            : {})}
          error={error(name)}
          {...explainProps(name)}
          choices={keys.map((key) => ({
            value: key,
            label: t(`accounting.settings.deferredBasis.${key}.label`),
            description: t(`accounting.settings.deferredBasis.${key}.description`),
          }))}
          onChange={(next) => set(name, next)}
        />
      );
    }
    if (name === 'exchangeGainLossPostingDate') {
      const keys = ['invoice', 'payment', 'reconciliationDate'] as const;
      const now = asText(value(name));
      const picked = keys.find((key) => key === now) ?? 'payment';
      const was = keys.find((key) => key === asText(current?.[name]));
      return (
        <ChoiceSettingRow<(typeof keys)[number]>
          key={name}
          id={name}
          controlId='settings-exchangeGainLossPostingDate'
          label={label(name)}
          hint={settingsHint(t, name)}
          value={picked}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          {...(was
            ? {
                previous: t(
                  `accounting.settings.postingDate.${was}.label`,
                ),
              }
            : {})}
          error={error(name)}
          {...explainProps(name)}
          choices={keys.map((key) => ({
            value: key,
            label: t(`accounting.settings.postingDate.${key}.label`),
            description: t(`accounting.settings.postingDate.${key}.description`),
          }))}
          onChange={(next) => set(name, next)}
        />
      );
    }
    if (ROLES.has(name))
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`settings-${name}`}
          label={label(name)}
          hint={settingsHint(t, name)}
          changed={form.changed(name)}
          previous={showRole(current?.[name])}
          error={error(name)}
          {...explainProps(name)}
          control={
            canUpdate ? (
              <RoleField
                id={`settings-${name}`}
                label={label(name)}
                value={asText(value(name))}
                onChange={(next) => set(name, next)}
              />
            ) : (
              <ReadOnlyValue empty={t('accounting.common.none')}>
                {asText(current?.[name])
                  ? showRole(current?.[name])
                  : undefined}
              </ReadOnlyValue>
            )
          }
        />
      );
    if (name === 'repostAllowedTypes')
      return (
        <RepostTypesRow
          key={name}
          label={label(name)}
          value={asText(value(name))}
          saved={asText(current?.[name])}
          canUpdate={canUpdate}
          changed={form.changed(name)}
          error={error(name)}
          explain={explainOf(name)}
          onChange={(next) => set(name, next)}
        />
      );
    if (name === 'defaultAgeingRange')
      return (
        <AgeingRow
          key={name}
          value={ageing}
          saved={asText(current?.defaultAgeingRange)}
          disabled={!canUpdate}
          changed={form.changed(name)}
          error={error(name)}
          touched={ageingTouched}
          onTouch={() => setAgeingTouched(true)}
          onChange={(next) => set(name, next)}
          explain={explainOf(name)}
        />
      );
    if (REMARKS.has(name)) {
      const unit = t(`accounting.settings.${REMARKS.get(name)}`);
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`settings-${name}`}
          label={label(name)}
          hint={settingsHint(t, name)}
          changed={form.changed(name)}
          previous={`${asText(current?.[name])} ${unit}`}
          error={error(name)}
          {...explainProps(name)}
          control={
            canUpdate ? (
              <InputGroup className='max-w-44 pointer-coarse:h-11'>
                <InputGroupInput
                  id={`settings-${name}`}
                  inputMode='numeric'
                  autoComplete='off'
                  aria-label={label(name)}
                  aria-invalid={error(name) ? true : undefined}
                  className='text-right tabular-nums'
                  value={asText(value(name))}
                  onChange={(event) =>
                    set(name, event.target.value.replace(/\D/gu, ''))
                  }
                />
                <InputGroupAddon align='inline-end' className='font-normal'>
                  {unit}
                </InputGroupAddon>
              </InputGroup>
            ) : (
              <ReadOnlyValue>
                {`${asText(current?.[name])} ${unit}`}
              </ReadOnlyValue>
            )
          }
        />
      );
    }
    return null;
  };

  const rowsOf = (group: FieldGroup): ReactElement[] => {
    // The role that bypasses the overdue block shows only while the block is on, in a band under its switch.
    const out: ReactElement[] = [];
    for (const name of group.rows) {
      if (
        name === 'roleAllowedToBypassOverdueBilling' ||
        name === 'staleDays' ||
        name === 'submitJournalEntries'
      )
        continue;
      const row = rowFor(name);
      if (row) out.push(row);
      // accounts_settings.json: `stale_days` depends on `allow_stale == 0`, so it shows only while old rates are refused.
      if (name === 'allowStale')
        out.push(
          <RevealRows
            key='stale'
            caption={t('accounting.settings.revealStale')}
            open={value('allowStale') !== true}
          >
            {rowFor('staleDays')}
          </RevealRows>,
        );
      // accounts_settings.json: `submit_journal_entries` depends on `book_deferred_entries_via_journal_entry`.
      if (name === 'bookDeferredEntriesViaJournalEntry')
        out.push(
          <RevealRows
            key='submitJournal'
            caption={t('accounting.settings.revealSubmitJournal')}
            open={value('bookDeferredEntriesViaJournalEntry') === true}
          >
            {rowFor('submitJournalEntries')}
          </RevealRows>,
        );
      if (name === 'enableOverdueBillingThreshold')
        out.push(
          <RevealRows
            key='bypass'
            caption={t('accounting.settings.revealOverdue')}
            open={value('enableOverdueBillingThreshold') === true}
          >
            {rowFor('roleAllowedToBypassOverdueBilling')}
          </RevealRows>,
        );
    }
    return out;
  };

  const changedRows = (group: FieldGroup): number =>
    group.rows.filter((row) =>
      row === 'taxSource'
        ? form.changed(TAX_ITEM) || form.changed(TAX_CHARGES)
        : form.changed(row),
    ).length;
  const errorRows = (group: FieldGroup): number =>
    group.rows.filter((row) =>
      row === 'taxSource'
        ? error(TAX_ITEM) !== undefined || error(TAX_CHARGES) !== undefined
        : error(row) !== undefined,
    ).length;
  const indexItems: GroupIndexItem[] = SETTINGS_GROUPS.map((group) => {
    const changed = changedRows(group);
    const errors = errorRows(group);
    return {
      id: `settings-group-${group.id}`,
      tone: group.tone,
      icon: group.icon,
      title: t(`accounting.settings.groupShort.${group.id}`),
      count: String(group.rows.length),
      ...(changed ? { changed } : {}),
      ...(errors ? { errors } : {}),
    };
  });
  const rowsTotal = SETTINGS_GROUPS.reduce(
    (sum, group) => sum + group.rows.length,
    0,
  );

  return (
    <AccountingSettingsPage>
      <FormFrame
        form={form}
        confirm={confirm}
        disabled={ageingBad}
        invalid={ageingBad ? ['defaultAgeingRange'] : []}
        onRefuse={() => setAgeingTouched(true)}
      >
        {current ? (
          <SettingsLayout
            index={
              <GroupIndex
                groups={indexItems}
                footer={t('accounting.settings.footerIndex', {
                  count: rowsTotal,
                })}
              />
            }
          >
            {SETTINGS_GROUPS.map((group) => (
              <SettingsGroup
                key={group.id}
                id={`settings-group-${group.id}`}
                tone={group.tone}
                icon={group.icon}
                title={groupTitle(group)}
                description={t(
                  `accounting.settings.groupDescriptions.${group.id}`,
                )}
              >
                {rowsOf(group)}
              </SettingsGroup>
            ))}
          </SettingsLayout>
        ) : null}
      </FormFrame>
      <AlertDialog
        open={asking}
        onOpenChange={(open) => {
          if (!open) answerRef.current?.(false);
        }}
      >
        <AlertDialogContent data-slot='immutable-dialog'>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('accounting.settings.immutable.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('accounting.settings.immutable.body')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {/* "Chưa bật" has the focus: Enter never turns it on by accident. */}
            <AlertDialogCancel autoFocus>
              {t('accounting.settings.immutable.keep')}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => answerRef.current?.(true)}>
              {t('accounting.settings.immutable.ok')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AccountingSettingsPage>
  );
}
