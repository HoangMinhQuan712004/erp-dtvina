import type { LucideIcon } from 'lucide-react';
import { ShoppingBasketIcon, ShoppingCartIcon, WarehouseIcon, CalculatorIcon } from 'lucide-react';

import type { ModuleKey } from './model.js';

export const MODULE_ICON: Readonly<Record<ModuleKey, LucideIcon>> = {
  purchasing: ShoppingBasketIcon,
  stock: WarehouseIcon,
  sales: ShoppingCartIcon,
  accounting: CalculatorIcon,
};
