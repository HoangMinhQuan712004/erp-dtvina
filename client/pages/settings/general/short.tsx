import { useTranslation } from '@nocobase/i18n/client';
import {
  Factory,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBasket,
  ShoppingCart,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import { IconTile } from '#components/icon-tile';
import { PickedValue } from '#components/picked-value';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Switch } from '#components/ui/switch';
import { forgetErpSettings } from '#hooks/use-erp-settings';
import { dayText } from '#lib/day-text';
import { useHiddenSettings } from '#lib/features';

import { FormFrame } from '../accounting/form-frame.js';
import {
  asText,
  useAccountingForm,
  type Value,
} from '../accounting/use-form.js';
import { SettingsModulePage } from '../settings-module-page.js';

/**
 * Thiết lập Bán hàng, Mua hàng, Kho and Sản xuất of the short forms (`fullEntry` closed; owner, 24/12/2026;
 * storage/ui-workflow/qt-bo-o/giao-thiet-lap.md): a few things a person decides, each with what it does in words. The
 * full forms keep `page.tsx` and `stock/settings.tsx`; the data, the save bar and the leave question are the same.
 */
export type ShortGroup = 'selling' | 'buying' | 'stock' | 'manufacturing';

type Field =
  | {
      readonly name: string;
      readonly kind: 'percent';
      /** The figure the example starts from. */
      readonly from: number;
      readonly initial: number;
    }
  | { readonly name: string; readonly kind: 'days'; readonly initial: number }
  | {
      readonly name: string;
      readonly kind: 'switch';
      readonly initial: boolean;
    }
  /** A yes or no as two words; `initial` is the stored value of the first. */
  | {
      readonly name: string;
      readonly kind: 'choice';
      readonly initial: boolean;
    }
  | { readonly name: string; readonly kind: 'date' }
  | { readonly name: string; readonly kind: 'warehouse' };

const PAGES: Readonly<
  Record<ShortGroup, { icon: LucideIcon; tone: Tone; fields: readonly Field[] }>
> = {
  selling: {
    icon: ShoppingCart,
    tone: 'orange',
    fields: [
      {
        name: 'overDeliveryAllowance',
        kind: 'percent',
        from: 1000,
        initial: 5,
      },
      { name: 'validateSellingPrice', kind: 'choice', initial: false },
    ],
  },
  buying: {
    icon: ShoppingBasket,
    tone: 'blue',
    fields: [
      { name: 'overReceiptAllowance', kind: 'percent', from: 1000, initial: 5 },
      { name: 'autoFillLastRate', kind: 'switch', initial: true },
    ],
  },
  stock: {
    icon: Warehouse,
    tone: 'teal',
    fields: [
      { name: 'autoReorder', kind: 'switch', initial: true },
      { name: 'allowNegativeStock', kind: 'choice', initial: false },
      { name: 'batchExpiryAlertDays', kind: 'days', initial: 30 },
      { name: 'stockFrozenUpto', kind: 'date' },
    ],
  },
  manufacturing: {
    icon: Factory,
    tone: 'amber',
    fields: [
      {
        name: 'overproductionPercentageForWorkOrder',
        kind: 'percent',
        from: 1000,
        initial: 5,
      },
      {
        name: 'transferExtraMaterialsPercentage',
        kind: 'percent',
        from: 100,
        initial: 10,
      },
      { name: 'defaultWipWarehouseId', kind: 'warehouse' },
      { name: 'defaultFgWarehouseId', kind: 'warehouse' },
    ],
  },
};

const HOLD_AFTER_MS = 400;
const HOLD_EVERY_MS = 80;

/** A whole number with a button each side; a held button keeps going. */
function Stepper({
  id,
  label,
  value,
  unit,
  min,
  max,
  invalid,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  readonly invalid: boolean;
  readonly onChange: (next: number | '') => void;
}): ReactElement {
  const { t } = useTranslation();
  // The text as typed, while it is being typed ("2," on the way to "2,5").
  const [typed, setTyped] = useState<string>();
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const timer = useRef<number | undefined>(undefined);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  const step = (by: number) => {
    const next = Math.min(
      max,
      Math.max(min, (Number(latest.current) || 0) + by),
    );
    latest.current = String(next);
    setTyped(undefined);
    onChange(next);
  };
  const button = (by: number, Icon: LucideIcon, name: string) => (
    <Button
      type='button'
      variant='ghost'
      aria-label={`${name}: ${label}`}
      disabled={by < 0 ? Number(value) <= min : Number(value) >= max}
      className='h-full w-[34px] shrink-0 touch-none rounded-none text-muted-foreground @max-[640px]/settings:w-[52px]'
      onPointerDown={(event: PointerEvent) => {
        if (event.button !== 0) return;
        step(by);
        const again = (wait: number) => {
          timer.current = window.setTimeout(() => {
            step(by);
            again(HOLD_EVERY_MS);
          }, wait);
        };
        again(HOLD_AFTER_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // The keyboard's press; a pointer has already stepped.
      onClick={(event) => {
        if (event.detail === 0) step(by);
      }}
    >
      <Icon />
    </Button>
  );
  const shown = typed ?? value;
  return (
    <div
      className={cn(
        'flex h-[34px] w-[148px] items-center overflow-hidden rounded-[8px] border border-input bg-background focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15 pointer-coarse:h-[44px] @max-[640px]/settings:h-[44px] @max-[640px]/settings:w-full',
        invalid && 'border-destructive',
      )}
    >
      {button(-1, Minus, t('generalSettings.short.less'))}
      <label className='flex h-full min-w-0 flex-1 cursor-text items-center justify-center gap-1'>
        <input
          id={id}
          aria-label={label}
          aria-invalid={invalid || undefined}
          inputMode='numeric'
          autoComplete='off'
          value={shown}
          style={{ width: `${Math.max(shown.length, 1) + 0.5}ch` }}
          className='min-w-0 bg-transparent text-right text-[14px] font-semibold tabular-nums outline-none pointer-coarse:text-[16px]'
          onFocus={(event) => event.target.select()}
          onBlur={() => setTyped(undefined)}
          onChange={(event) => {
            const text = event.target.value.trim();
            if (!/^\d{0,4}([.,]\d{0,2})?$/u.test(text)) return;
            const number = Number(text.replace(',', '.'));
            if (number > max) return;
            setTyped(text);
            onChange(text === '' ? '' : number);
          }}
        />
        <span className='text-[13px] text-muted-foreground'>{unit}</span>
      </label>
      {button(1, Plus, t('generalSettings.short.more'))}
    </div>
  );
}

/** Two words side by side, the chosen one raised. */
function TwoChoices({
  label,
  words,
  first,
  onChange,
}: {
  readonly label: string;
  readonly words: readonly [string, string];
  readonly first: boolean;
  readonly onChange: (first: boolean) => void;
}): ReactElement {
  return (
    <div
      role='radiogroup'
      aria-label={label}
      className='flex h-[34px] w-[200px] rounded-[8px] bg-muted p-[3px] pointer-coarse:h-[44px] @max-[640px]/settings:h-[44px] @max-[640px]/settings:w-full'
    >
      {words.map((word, index) => {
        const chosen = first === (index === 0);
        return (
          <label
            key={word}
            className={cn(
              'flex flex-1 cursor-pointer items-center justify-center rounded-[6px] text-[13px] font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
              chosen
                ? 'bg-background font-semibold text-primary shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <input
              type='radio'
              className='sr-only'
              name={label}
              checked={chosen}
              onChange={() => onChange(index === 0)}
            />
            {word}
          </label>
        );
      })}
    </div>
  );
}

/** The figure an order asks and how far past it the share lets things go. */
function Reach({
  percent,
  base,
  reach,
}: {
  readonly percent: number;
  readonly base: string;
  readonly reach: string;
}): ReactElement {
  return (
    <div data-slot='share-bar' className='w-full'>
      <div aria-hidden className='flex h-[9px] gap-[3px]'>
        <span className='grow rounded-full bg-border' />
        {percent > 0 ? (
          <span
            data-slot='share-bar-over'
            className='basis-0 rounded-full bg-tone-amber'
            style={{ flexGrow: (percent / 100) * 3 }}
          />
        ) : null}
      </div>
      <div className='mt-[5px] flex justify-between gap-2 text-[12px] tabular-nums'>
        <span className='text-muted-foreground'>{base}</span>
        <span className='font-semibold text-tone-amber-foreground'>
          {reach}
        </span>
      </div>
    </div>
  );
}

function Row({
  name,
  title,
  line,
  middle,
  control,
  error,
  inline = false,
}: {
  readonly name: string;
  readonly title: string;
  readonly line: ReactNode;
  readonly middle?: ReactNode;
  readonly control: ReactNode;
  readonly error?: string;
  /** A switch stays beside its words on a phone. */
  readonly inline?: boolean;
}): ReactElement {
  return (
    <div
      id={name}
      data-slot='setting-row'
      data-setting-id={name}
      className={cn(
        'flex min-h-[76px] items-center gap-[28px] border-t px-[20px] py-[14px] first:border-t-0 @max-[640px]/settings:gap-[10px] @max-[640px]/settings:px-[14px]',
        !inline && '@max-[640px]/settings:flex-wrap',
      )}
    >
      <div
        className={cn(
          'min-w-0 flex-1',
          !inline && '@max-[640px]/settings:basis-full',
        )}
      >
        <h2 className='text-[15px] leading-snug font-medium'>{title}</h2>
        <p className='mt-[2px] text-[13.25px] leading-snug text-muted-foreground @max-[640px]/settings:text-[13.5px]'>
          {line}
        </p>
        {error ? (
          <p role='alert' className='mt-1 text-13 text-destructive'>
            {error}
          </p>
        ) : null}
      </div>
      {middle ? (
        <div className='w-[260px] shrink-0 @max-[640px]/settings:w-full'>
          {middle}
        </div>
      ) : null}
      <div
        className={cn(
          'flex w-[200px] shrink-0 justify-end',
          inline
            ? '@max-[640px]/settings:w-auto'
            : '@max-[640px]/settings:w-full',
        )}
      >
        {control}
      </div>
    </div>
  );
}

export function ShortSettingsPage({
  group,
}: {
  readonly group: ShortGroup;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const page = PAGES[group];
  const words = `generalSettings.short.${group}`;
  const form = useAccountingForm(`settings/${group}`, (draft) => draft, {
    tab: t(`generalSettings.${group}.tab`),
    consequence: () => t('generalSettings.short.saved'),
  });
  const hidden = useHiddenSettings(group);
  const fields = page.fields.filter((field) => !hidden.has(field.name));
  // What other screens read of these settings is read again after the page is left.
  useEffect(() => () => forgetErpSettings(), []);
  const { current, canUpdate, value, set, error } = form;
  const number = (amount: number) =>
    amount.toLocaleString(i18n.language, { maximumFractionDigits: 2 });
  const initialOf = (field: Field): Value | undefined =>
    'initial' in field ? field.initial : undefined;
  const atDefaults = fields.every((field) => {
    const initial = initialOf(field);
    if (initial === undefined) return true;
    const now = value(field.name);
    return typeof initial === 'boolean'
      ? (now === true) === initial
      : now !== '' && Number(now) === initial;
  });
  const toDefaults = () => {
    for (const field of fields) {
      const initial = initialOf(field);
      if (initial !== undefined) set(field.name, initial);
    }
  };

  const row = (field: Field): ReactElement => {
    const { name } = field;
    const base = `${words}.${name}`;
    const title = t(`${base}.title`);
    const id = `general-${group}-${name}`;
    const common = { name, title, error: error(name) };
    if (field.kind === 'percent') {
      const percent = Math.min(Number(value(name)) || 0, 100);
      return (
        <Row
          key={name}
          {...common}
          line={t(`${base}.line`)}
          middle={
            <Reach
              percent={percent}
              base={t(`${base}.base`, { amount: number(field.from) })}
              reach={
                percent > 0
                  ? t(`${base}.reach`, {
                      amount: number((field.from * (100 + percent)) / 100),
                    })
                  : t('generalSettings.short.noRoom')
              }
            />
          }
          control={
            canUpdate ? (
              <Stepper
                id={id}
                label={title}
                value={asText(value(name))}
                unit='%'
                min={0}
                max={100}
                invalid={error(name) !== undefined}
                onChange={(next) => set(name, next)}
              />
            ) : (
              <span className='text-sm font-semibold'>{`${number(percent)}%`}</span>
            )
          }
        />
      );
    }
    if (field.kind === 'days') {
      const days = Number(value(name)) || field.initial;
      const until = new Date();
      until.setDate(until.getDate() + days);
      const day = `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}`;
      const [before, after] = t(`${base}.line`, { date: '|' }).split('|');
      return (
        <Row
          key={name}
          {...common}
          line={
            <>
              {before}
              <strong className='font-semibold text-foreground'>
                {dayText(day)}
              </strong>
              {after}
            </>
          }
          control={
            canUpdate ? (
              <Stepper
                id={id}
                label={title}
                value={asText(value(name))}
                unit={t('generalSettings.short.days')}
                min={1}
                max={3650}
                invalid={error(name) !== undefined}
                onChange={(next) => set(name, next)}
              />
            ) : (
              <span className='text-sm font-semibold'>
                {`${number(days)} ${t('generalSettings.short.days')}`}
              </span>
            )
          }
        />
      );
    }
    if (field.kind === 'switch') {
      const on = value(name) === true;
      return (
        <Row
          key={name}
          {...common}
          inline
          line={t(`${base}.line`)}
          control={
            canUpdate ? (
              <Switch
                id={id}
                aria-label={title}
                checked={on}
                onCheckedChange={(next) => set(name, next)}
                // The mock's 40 by 23; the theme's own selector needs `!`.
                className='!h-[23px] !w-[40px] pointer-coarse:after:-inset-y-[11px] [&>span]:!size-[18px] [&>span]:!translate-x-[1.5px] data-checked:[&>span]:!translate-x-[18.5px]'
              />
            ) : (
              <span className='text-sm font-semibold'>
                {t(on ? 'generalSettings.on' : 'generalSettings.off')}
              </span>
            )
          }
        />
      );
    }
    if (field.kind === 'choice') {
      const first = (value(name) === true) === field.initial;
      const pair = [t(`${base}.first.word`), t(`${base}.second.word`)] as const;
      return (
        <Row
          key={name}
          {...common}
          line={t(`${base}.${first ? 'first' : 'second'}.line`)}
          control={
            canUpdate ? (
              <TwoChoices
                label={title}
                words={pair}
                first={first}
                onChange={(next) =>
                  set(name, next ? field.initial : !field.initial)
                }
              />
            ) : (
              <span className='text-sm font-semibold'>
                {pair[first ? 0 : 1]}
              </span>
            )
          }
        />
      );
    }
    if (field.kind === 'date') {
      const chosen = asText(value(name));
      return (
        <Row
          key={name}
          {...common}
          line={t(`${base}.line`)}
          control={
            canUpdate ? (
              <DatePicker
                id={id}
                label={title}
                value={chosen}
                placeholder={t(`${base}.empty`)}
                className='!h-[34px] w-[200px] pointer-coarse:!h-[44px] @max-[640px]/settings:!h-[44px] @max-[640px]/settings:w-full'
                onChange={(next) => set(name, next || null)}
              />
            ) : (
              <span className='text-sm font-semibold'>
                {chosen ? dayText(chosen) : t(`${base}.empty`)}
              </span>
            )
          }
        />
      );
    }
    const source = 'documents/workstation/options/warehouseId';
    const chosen = (value(name) as string | null) || null;
    return (
      <Row
        key={name}
        {...common}
        line={t(`${base}.line`)}
        control={
          canUpdate ? (
            <div className='w-full'>
              <CatalogPicker
                triggerClassName='!h-[34px] items-center text-[13.5px] pointer-coarse:!h-[44px] @max-[640px]/settings:!h-[44px]'
                id={id}
                label={title}
                noun={t(`${words}.warehouseNoun`)}
                source={source}
                invalid={error(name) !== undefined}
                value={chosen}
                icon={Warehouse}
                tone='teal'
                onChange={(next) => set(name, next)}
              />
            </div>
          ) : (
            <span className='text-sm font-semibold'>
              <PickedValue
                source={source}
                value={chosen ?? ''}
                empty={t('generalSettings.unset')}
              />
            </span>
          )
        }
      />
    );
  };

  const title = t(`generalSettings.${group}.title`);
  return (
    <SettingsModulePage layout='form' bare title={title}>
      <div className='flex items-center justify-between gap-3'>
        <div className='flex min-w-0 items-center gap-3 max-sm:sr-only'>
          <IconTile
            icon={page.icon}
            tone={page.tone}
            size={40}
            className='!size-[38px] !rounded-[10px]'
          />
          <h1 className='text-[22px] leading-tight font-semibold tracking-tight'>
            {title}
          </h1>
        </div>
        {canUpdate && current ? (
          <Button
            type='button'
            // `ghost`, bordered: the compact theme draws `outline` as a blue action, the mock a quiet grey button.
            variant='ghost'
            className='ml-auto !h-[34px] shrink-0 !rounded-[8px] border-input bg-background !px-[12px] !text-[14px] pointer-coarse:!h-[44px]'
            disabled={atDefaults}
            onClick={toDefaults}
          >
            <RotateCcw data-icon='inline-start' />
            {t('generalSettings.short.reset')}
          </Button>
        ) : null}
      </div>
      <div className='min-[640px]:[&_[data-slot=save-bar]]:fixed min-[640px]:[&_[data-slot=save-bar]]:right-[28px] min-[640px]:[&_[data-slot=save-bar]]:bottom-[16px] min-[640px]:[&_[data-slot=save-bar]]:!m-0 min-[640px]:[&_[data-slot=save-bar]]:!rounded-[12px] min-[640px]:[&_[data-slot=save-bar]]:!py-[9px] min-[640px]:[&_[data-slot=save-bar]]:!pr-[10px] min-[640px]:[&_[data-slot=save-bar]]:!pl-[16px] [&_[data-slot=save-bar]_kbd]:hidden min-[640px]:[&_[data-slot=save-bar]_button]:!h-[34px] [&_[data-slot=save-bar]_button[type=button]]:!border-input [&_[data-slot=save-bar]_button[type=button]]:!bg-background'>
        <FormFrame
          form={form}
          barTitle={t('generalSettings.short.changed', {
            count: form.changedFields.length,
          })}
        >
          <section className='overflow-hidden rounded-xl border bg-card text-card-foreground'>
            {fields.map(row)}
          </section>
        </FormFrame>
      </div>
    </SettingsModulePage>
  );
}
