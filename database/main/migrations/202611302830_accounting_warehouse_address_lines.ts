import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The warehouse's address is by line, as `warehouse.json` 132 to 195 has it, and the one text box `address` goes (the owner's order
 * of 2026-11-30, "cứ xoá đi, data test không ấy mà"). New columns, all Data of 140 characters at most and none required: `emailId`
 * (`email_id`), `phoneNo` (`phone_no`), `mobileNo` (`mobile_no`), `addressLine1` and `addressLine2` (`address_line_1`,
 * `address_line_2`), `city`, `state`, `pin`.
 *
 * What an old address said is not lost: its first 140 characters become `addressLine1`, then the column goes. Self-contained: the
 * columns are written out. `down` makes `address` again (text, null) and writes `addressLine1` back into it; the other lines are
 * dropped with their columns.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302830_accounting_warehouse_address_lines',
  async up({ builder, query }) {
    await builder.alterCollection('warehouses', (c) => {
      c.string('emailId', { length: 140 }).nullable();
      c.string('phoneNo', { length: 140 }).nullable();
      c.string('mobileNo', { length: 140 }).nullable();
      c.string('addressLine1', { length: 140 }).nullable();
      c.string('addressLine2', { length: 140 }).nullable();
      c.string('city', { length: 140 }).nullable();
      c.string('state', { length: 140 }).nullable();
      c.string('pin', { length: 140 }).nullable();
    });
    const rows = await query
      .selectFrom('warehouses')
      .select(['id', 'address'])
      .execute<{ id: string; address: string | null }>();
    for (const row of rows) {
      const text = (row.address ?? '').trim();
      if (!text) continue;
      await query
        .updateTable('warehouses')
        .set({ addressLine1: text.slice(0, 140) })
        .where('id', '=', row.id)
        .execute();
    }
    await builder.alterCollection('warehouses', (c) => {
      c.dropFields('address');
    });
  },
  async down({ builder, query }) {
    await builder.alterCollection('warehouses', (c) => {
      c.text('address').nullable();
    });
    const rows = await query
      .selectFrom('warehouses')
      .select(['id', 'addressLine1'])
      .execute<{ id: string; addressLine1: string | null }>();
    for (const row of rows) {
      if (!row.addressLine1) continue;
      await query
        .updateTable('warehouses')
        .set({ address: row.addressLine1 })
        .where('id', '=', row.id)
        .execute();
    }
    await builder.alterCollection('warehouses', (c) => {
      c.dropFields(
        'emailId',
        'phoneNo',
        'mobileNo',
        'addressLine1',
        'addressLine2',
        'city',
        'state',
        'pin',
      );
    });
  },
});

export default migration;
