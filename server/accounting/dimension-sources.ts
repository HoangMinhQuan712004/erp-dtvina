import type { DocumentRegistry } from '../documents/registry.js';
import { RESERVED_TYPES } from './dimension-rules.js';

/**
 * The catalogs a dimension can be made of: what the "Dimension" box of the screen offers (`validate_doctype`'s list: every doctype
 * but the ones the books are built on). The same rule `accountingDimensionRules` checks on save.
 */
export function dimensionSourceTypes(
  registry: DocumentRegistry,
): { readonly type: string; readonly title: string; readonly subsystem: string }[] {
  return registry
    .list()
    .filter((type) => type.kind === 'catalog' && !RESERVED_TYPES.has(type.key))
    .map((type) => ({
      type: type.key,
      title: type.title,
      subsystem: String(type.subsystem),
    }));
}
