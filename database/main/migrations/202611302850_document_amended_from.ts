import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Amend, as Frappe has it (`form.js` amend_doc, :1513; `naming.py` _set_amended_name, :579; every submittable doctype's
 * `amended_from`): a cancelled document is amended into a new draft that points back at it and is named like it with `-1`.
 *
 * One new column on the central registry, `docRegistry.amendedFrom` (the key `<type>:<id>` of the cancelled document, at most
 * 120 characters, empty for every document that is not an amendment), and a unique index on it: a document is amended once
 * (`frappe.client.is_document_amended`), and two amendments racing for the same one cannot both be saved. No row is changed.
 *
 * Self-contained. `down` drops the constraint and the column.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302850_document_amended_from',
  async up({ builder }) {
    await builder.alterCollection('docRegistry', (c) => {
      c.string('amendedFrom', { length: 120 }).nullable();
    });
    await builder.alterCollection('docRegistry', (c) => {
      c.unique(['amendedFrom'], { name: 'uq_doc_registry_amended_from' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('docRegistry', (c) => {
      c.dropConstraint('uq_doc_registry_amended_from');
    });
    await builder.alterCollection('docRegistry', (c) => {
      c.dropFields('amendedFrom');
    });
  },
});

export default migration;
