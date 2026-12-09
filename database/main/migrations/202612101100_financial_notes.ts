import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Bản thuyết minh Báo cáo tài chính (B09) của Thông tư 133 (docs/design/accounting-fields/bctc-bo-sung.md mục 2): một lần lập cho mỗi (năm
 * tài chính, mẫu), có trạng thái nháp hoặc đã chốt.
 *
 * - `financialNotes` (danh mục: `name` là "B09-DNSN 2026", duy nhất; `noteForm` là mẫu `b09dnn`, `b09dnnklt` hoặc `b09dnsn`; `noteState` là
 *   `draft` hoặc `final`; `noteVersion` là khóa lạc quan; `snapshot` là ảnh chụp số tự lập lúc chốt, để năm sau lấy "Đầu năm" và "Năm trước"
 *   từ thuyết minh đã chốt như Điều 81 mục 2.5.5 nói). Duy nhất theo (năm tài chính, mẫu).
 * - `financialNoteTexts`: phần chữ do người lập viết, khóa là `partKey` (số thứ tự dòng của mẫu).
 * - `financialNoteCells`: ô số nhập tay, khóa là (`rowKey`, `col`); `note` giữ tên của dòng do người lập đặt (cột -1) hoặc ghi chú của ô.
 *
 * Không có khóa ngoại (quy ước của khung). Tự đủ: mọi cột viết ra đủ. `down` xóa theo thứ tự ngược.
 */
const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).notNull();
};

const migration: MigrationDefinition = defineMigration({
  name: '202612101100_financial_notes',
  async up({ builder }) {
    await builder.createCollection('financialNotes', (c) => {
      catalogColumns(c);
      c.string('fiscalYear', { length: 64 }).notNull();
      c.string('noteForm', { length: 16 }).notNull();
      c.string('noteState', { length: 16 }).notNull().defaultTo('draft');
      c.datetime('finalizedAt').nullable();
      c.string('finalizedById', { length: 64 }).nullable();
      c.integer('noteVersion').notNull().defaultTo(1);
      c.text('snapshot').nullable();
      // The year sorts through its record's name in the list; no foreign key (as in the other catalogs).
      c.belongsTo('fiscalYearRecord', 'fiscalYears', {
        foreignKey: 'fiscalYear',
        targetKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_financial_notes' });
      c.index(['createdAt', 'id'], { name: 'ix_financial_notes_created' });
      c.unique(['code'], { name: 'uq_financial_notes_code' });
      c.unique(['name'], { name: 'uq_financial_notes_name' });
      c.unique(['fiscalYear', 'noteForm'], {
        name: 'uq_financial_notes_year_form',
      });
      c.index(['active'], { name: 'ix_financial_notes_active' });
      c.index(['ownerId'], { name: 'ix_financial_notes_owner' });
      c.index(['noteForm'], { name: 'ix_financial_notes_form' });
      c.index(['noteState'], { name: 'ix_financial_notes_state' });
    });
    await builder.createCollection('financialNoteTexts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('noteId', { length: 64 }).notNull();
      c.integer('partKey').notNull();
      c.text('text').notNull();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_financial_note_texts' });
      c.unique(['noteId', 'partKey'], { name: 'uq_financial_note_texts_part' });
    });
    await builder.createCollection('financialNoteCells', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('noteId', { length: 64 }).notNull();
      c.string('rowKey', { length: 64 }).notNull();
      c.integer('col').notNull();
      c.decimal('amount', { precision: 21, scale: 4 }).nullable();
      c.text('note').nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_financial_note_cells' });
      c.unique(['noteId', 'rowKey', 'col'], {
        name: 'uq_financial_note_cells_cell',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('financialNoteCells');
    await builder.dropCollection('financialNoteTexts');
    await builder.dropCollection('financialNotes');
  },
});

export default migration;
