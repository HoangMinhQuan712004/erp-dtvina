import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  Factory,
  MonitorSmartphone,
  ShoppingBasket,
  ShoppingCart,
  Wallet,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';

import type { Tone } from '#components/tone';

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
  },
  purchasing: {
    icon: ShoppingBasket,
    tone: 'blue',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-blue),var(--tone-blue-foreground)_35%)] text-card',
    soft: 'bg-tone-blue-surface',
    text: 'text-tone-blue-foreground',
  },
  stock: {
    icon: Warehouse,
    tone: 'teal',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-teal),var(--tone-teal-foreground)_35%)] text-card',
    soft: 'bg-tone-teal-surface',
    text: 'text-tone-teal-foreground',
  },
  manufacturing: {
    icon: Factory,
    tone: 'amber',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-amber),var(--tone-amber-foreground)_35%)] text-card',
    soft: 'bg-tone-amber-surface',
    text: 'text-tone-amber-foreground',
  },
  assets: {
    icon: MonitorSmartphone,
    tone: 'violet',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-violet),var(--tone-violet-foreground)_35%)] text-card',
    soft: 'bg-tone-violet-surface',
    text: 'text-tone-violet-foreground',
  },
  collect: {
    icon: Banknote,
    tone: 'green',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-green),var(--tone-green-foreground)_35%)] text-card',
    soft: 'bg-tone-green-surface',
    text: 'text-tone-green-foreground',
  },
  pay: {
    icon: Wallet,
    tone: 'rose',
    solid:
      'bg-[color-mix(in_srgb,var(--tone-rose),var(--tone-rose-foreground)_35%)] text-card',
    soft: 'bg-tone-rose-surface',
    text: 'text-tone-rose-foreground',
  },
};

/** The strings of the role page. */
export function useWord() {
  const { t } = useTranslation();
  return (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.rolePage.${key}`, values));
}
