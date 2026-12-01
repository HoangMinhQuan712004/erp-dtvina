import { COMPANY_CATALOG_LINKS } from '../accounting/company.js';
import type { ExternalCatalogLink } from '../documents/registry.js';

/**
 * Every column of a table no document type owns that holds the id of a catalog record. Frappe refuses to delete a record anything
 * still links to, whatever table holds the link (`frappe/model/delete_doc.py check_if_doc_is_linked`), so each of these counts as a
 * use when a catalog record is deleted (`DocumentService.usageOf`). The columns of document types are found from their `catalog`
 * fields; a column that only has a `belongsTo` relation in its migration is declared here. `tests/server/catalog-masters.test.ts`
 * fails when a relation to a catalog's table is in neither place.
 *
 * `key` is the document type the table belongs to (the delete dialog names it and links to its list; its own title is used when it is
 * registered), or `company`, which is no type and has its own title.
 */
const link = (
  collection: string,
  field: string,
  catalog: string,
  key: string,
  title = `catalogs.types.${key}`,
): ExternalCatalogLink => ({ collection, field, catalog, key, title });

export const EXTERNAL_CATALOG_LINKS: readonly ExternalCatalogLink[] = [
  // The company's settings row (company.json links); it is no document type, so its title is a catalog word of its own.
  ...COMPANY_CATALOG_LINKS.map(([field, , catalog]) =>
    link('companies', field, catalog, 'company'),
  ),
  // dunning.json `letter_head`: a text field of the type in the form, but a link to the catalog in the table. (Its `language` and the
  // letter text's are catalog fields of their types, so the registry counts them itself.)
  link('dunnings', 'letterHead', 'letterHead', 'dunning'),
  // asset_depreciation_schedule.json `finance_book`: the schedule belongs to the asset card.
  link('assetDepreciationSchedules', 'financeBook', 'financeBook', 'asset'),
];
