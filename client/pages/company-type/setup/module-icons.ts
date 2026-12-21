import type { LucideIcon } from 'lucide-react';
import {
  CalculatorIcon,
  FactoryIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  WarehouseIcon,
} from 'lucide-react';

import type { ModuleKey } from './model.js';

export const MODULE_ICON: Readonly<Record<ModuleKey, LucideIcon>> = {
  purchasing: ShoppingBasketIcon,
  stock: WarehouseIcon,
  sales: ShoppingCartIcon,
  manufacturing: FactoryIcon,
  accounting: CalculatorIcon,
};
