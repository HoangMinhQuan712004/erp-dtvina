import { catalog, field } from '../catalogs/types.js';
import {
  defineDocumentType,
  type DocumentType,
} from '../documents/registry.js';
import { operationLine } from './bom-types.js';
import { MANUFACTURING_SUBSYSTEM } from './subsystem.js';

/**
 * Quy trình công đoạn (ERPNext `manufacturing/doctype/routing`): a name, a disabled flag and the table of operations of a BOM (a row is
 * the same child, BOM Operation). Its tables are `routings` and `routingOperations` (`202612250320_manufacturing_routing`). A BOM that
 * picks it takes its operations from it (`bom.ts`, `set_operations_from_routing`, bom.py:654-665). The code is the numbering page's
 * (`QT01`); the name is unique, as ERPNext names a routing by its name.
 */
export const ROUTING = 'routing';
export const ROUTING_COLLECTION = 'routings';
export const ROUTING_OPERATIONS_COLLECTION = 'routingOperations';

export function routingType(): DocumentType {
  return defineDocumentType({
    ...catalog(
      ROUTING,
      ROUTING_COLLECTION,
      MANUFACTURING_SUBSYSTEM,
      'QT',
      {
        description: field('description', { type: 'text', maxLength: 5000 }),
        operationCount: field('operationCount', { type: 'integer', min: 0 }),
      },
      [
        operationLine(
          'operations',
          ROUTING_OPERATIONS_COLLECTION,
          'manufacturing.routing.lines.operations',
        ),
      ],
    ),
    numbering: { pattern: 'QT{##}' },
  });
}
