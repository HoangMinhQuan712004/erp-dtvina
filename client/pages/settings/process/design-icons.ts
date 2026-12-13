import {
  Calculator,
  FileText,
  Package,
  ShoppingCart,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

import { toneOf, type IdentityTone } from '#components/tone';

const BY_SUBSYSTEM: Readonly<Record<string, LucideIcon>> = {
  accounting: Calculator,
  purchasing: ShoppingCart,
  purchase: ShoppingCart,
  sales: TrendingUp,
  stock: Package,
};

/**
 * The icon and tone of a document type in the process screens: its subsystem's, the same on the list, in the drawer and
 * in the template screen (storage/ui-workflow/vong-3/quy-trinh-danh-so, v2/01 and v6/01).
 */
export function typeLook(subsystem: string): {
  readonly icon: LucideIcon;
  readonly tone: IdentityTone;
} {
  return {
    icon: BY_SUBSYSTEM[subsystem] ?? FileText,
    tone: toneOf(subsystem),
  };
}
