import { defineMigration } from '@nocobase/db';

/**
 * The picture of an item is a file the item names (chủ dự án 2026-12-22, ảnh mặt hàng): until now it was "the newest
 * image among the record's files", which cannot be changed or cleared and turns an attached drawing into the picture.
 * Items that already showed a picture that way keep it. Self-contained: the column and the types a browser draws are
 * written out here.
 */
const DRAWN = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];

const migration = defineMigration({
  name: '202612300100_item_image',

  async up({ builder, query }) {
    await builder.alterCollection('items', (c) => {
      c.string('imageFileId', { length: 64 }).nullable();
    });
    const files = await query
      .selectFrom('recordAttachments')
      .select(['id', 'recordId', 'ext', 'mimeType'])
      .where('type', '=', 'item')
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .execute<{
        id: string;
        recordId: string;
        ext: string;
        mimeType: string;
      }>();
    const done = new Set<string>();
    for (const file of files) {
      if (done.has(file.recordId)) continue;
      if (!file.mimeType.startsWith('image/')) continue;
      if (!DRAWN.includes(file.ext.toLowerCase())) continue;
      done.add(file.recordId);
      await query
        .updateTable('items')
        .set({ imageFileId: file.id })
        .where('id', '=', file.recordId)
        .execute();
    }
  },

  async down({ builder }) {
    await builder.alterCollection('items', (c) => {
      c.dropFields('imageFileId');
    });
  },
});

export default migration;
