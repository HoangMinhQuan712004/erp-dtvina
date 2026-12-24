import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  Building2,
  Lock,
  ShieldCheck,
  Factory,
  MonitorSmartphone,
  ShoppingBasket,
  ShoppingCart,
  Wallet,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';

import { toneOf, type Tone } from '#components/tone';

import type { Column } from './model.js';

export const COLUMN_LOOK: Readonly<
  Record<
    Column,
    {
      readonly icon: LucideIcon;
      readonly tone: Tone;
      readonly solid: string;
      readonly soft: string;
      readonly text: string;
      /** A ticked box of the column's own types (mock `mo-vt-3-rieng-luu`). */
      readonly check: string;
    }
  >
> = {
  sales: {
    icon: ShoppingCart,
    tone: 'orange',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-orange),var(--tone-orange-foreground)_35%)] text-card',
    soft: 'bg-tone-orange-surface',
    text: 'text-tone-orange-foreground',
    check:
      'data-checked:border-tone-orange-foreground data-checked:bg-tone-orange-foreground dark:data-checked:bg-tone-orange-foreground',
  },
  purchasing: {
    icon: ShoppingBasket,
    tone: 'blue',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-blue),var(--tone-blue-foreground)_35%)] text-card',
    soft: 'bg-tone-blue-surface',
    text: 'text-tone-blue-foreground',
    check:
      'data-checked:border-tone-blue-foreground data-checked:bg-tone-blue-foreground dark:data-checked:bg-tone-blue-foreground',
  },
  stock: {
    icon: Warehouse,
    tone: 'teal',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-teal),var(--tone-teal-foreground)_35%)] text-card',
    soft: 'bg-tone-teal-surface',
    text: 'text-tone-teal-foreground',
    check:
      'data-checked:border-tone-teal-foreground data-checked:bg-tone-teal-foreground dark:data-checked:bg-tone-teal-foreground',
  },
  manufacturing: {
    icon: Factory,
    tone: 'amber',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-amber),var(--tone-amber-foreground)_35%)] text-card',
    soft: 'bg-tone-amber-surface',
    text: 'text-tone-amber-foreground',
    check:
      'data-checked:border-tone-amber-foreground data-checked:bg-tone-amber-foreground dark:data-checked:bg-tone-amber-foreground',
  },
  assets: {
    icon: MonitorSmartphone,
    tone: 'violet',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-violet),var(--tone-violet-foreground)_35%)] text-card',
    soft: 'bg-tone-violet-surface',
    text: 'text-tone-violet-foreground',
    check:
      'data-checked:border-tone-violet-foreground data-checked:bg-tone-violet-foreground dark:data-checked:bg-tone-violet-foreground',
  },
  collect: {
    icon: Banknote,
    tone: 'green',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-green),var(--tone-green-foreground)_35%)] text-card',
    soft: 'bg-tone-green-surface',
    text: 'text-tone-green-foreground',
    check:
      'data-checked:border-tone-green-foreground data-checked:bg-tone-green-foreground dark:data-checked:bg-tone-green-foreground',
  },
  pay: {
    icon: Wallet,
    tone: 'rose',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-rose),var(--tone-rose-foreground)_35%)] text-card',
    soft: 'bg-tone-rose-surface',
    text: 'text-tone-rose-foreground',
    check:
      'data-checked:border-tone-rose-foreground data-checked:bg-tone-rose-foreground dark:data-checked:bg-tone-rose-foreground',
  },
};

/** The strings of the role page. */
export function useWord() {
  const { t } = useTranslation();
  return (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.rolePage.${key}`, values));
}

/**
 * The picture of a role (cards and the role's own head): the one module it mostly works in; the management building
 * when it works everywhere alike; the neutral one when several stand equal (money work beside buying and selling).
 */
export function roleLook(
  role: {
    readonly key: string;
    readonly unrestricted: boolean;
    readonly tone?: string | null;
  },
  columns: readonly Column[],
  barsOf: (column: Column) => number,
): readonly [LucideIcon, Tone] {
  if (role.unrestricted) return [Lock, 'slate'];
  const bars = columns.map((column) => [column, barsOf(column)] as const);
  const most = Math.max(0, ...bars.map(([, count]) => count));
  if (!most)
    return [ShieldCheck, (role.tone as Tone | null) ?? toneOf(role.key)];
  const top = bars.filter(([, count]) => count === most);
  if (top.length === columns.length) return [Building2, 'violet'];
  const one = top.length === 1 ? top[0][0] : undefined;
  return one && one !== 'collect' && one !== 'pay'
    ? [COLUMN_LOOK[one].icon, COLUMN_LOOK[one].tone]
    : [Building2, 'slate'];
}

/** The seven columns a role is drawn over, in order. */
export const ROLE_COLUMNS: readonly Column[] = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
  'collect',
  'pay',
];

/** What `GET …/roles/:key` says of a role's levels, as far as its picture needs it. */
export interface RoleLevelsOf {
  readonly subsystems: Readonly<
    Partial<
      Record<
        string,
        {
          readonly base: string;
          readonly level: string;
          readonly sides?: readonly string[];
        }
      >
    >
  >;
}

const BARS: Readonly<Record<string, number>> = { view: 1, work: 2, manage: 3 };

/** 0 to 3 bars for one column of a role. */
export function barsFromLevels(
  levels: RoleLevelsOf | undefined,
  column: Column,
): number {
  const side = column === 'collect' || column === 'pay';
  const held = levels?.subsystems[side ? 'money' : column];
  if (!held || (side && !held.sides?.includes(column))) return 0;
  return BARS[held.level === 'custom' ? held.base : held.level] ?? 0;
}
