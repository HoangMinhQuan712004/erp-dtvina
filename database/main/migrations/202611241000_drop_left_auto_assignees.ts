import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Removes the Chia tự động names (`orgUnitAutoAssignees`) of people no longer members of the unit
 * (`orgMemberships`): until 2026-11-24 moving or removing a member left their name there. Work was never dealt to
 * them (the router keeps members only), but the page sent the list back and `setIntake` refused it
 * (`INTAKE_INVALID`), so neither dispatchers nor Nhận việc could be saved for that unit.
 *
 * A unit in `auto` mode left with nobody named goes to `dispatch` (`intakeAutoMode` null): an empty list means every
 * member, while the router already sent that unit's work to its dispatchers. So what each unit does with new work is
 * unchanged. The organisation version (`orgState`, row 1) is raised so a cached tree is read again. No trail row:
 * this repairs data the code should not have left.
 *
 * Irreversible: the rows removed name people who left, and putting them back would only bring the refusal back.
 * Written out here, never imported, since the tables may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611241000_drop_left_auto_assignees',
  irreversible: true,
  async up({ query }) {
    const named = await query
      .selectFrom('orgUnitAutoAssignees')
      .select(['unitId', 'userId'])
      .execute<{ unitId: string; userId: string }>();
    if (!named.length) return;
    const unitIds = [...new Set(named.map((row) => String(row.unitId)))];
    const members = new Set<string>();
    for (let at = 0; at < unitIds.length; at += 500)
      for (const row of await query
        .selectFrom('orgMemberships')
        .select(['unitId', 'userId'])
        .where('unitId', 'in', unitIds.slice(at, at + 500))
        .execute<{ unitId: string; userId: string }>())
        members.add(`${String(row.unitId)}\u0000${String(row.userId)}`);
    const left = named.filter(
      (row) => !members.has(`${String(row.unitId)}\u0000${String(row.userId)}`),
    );
    if (!left.length) return;
    for (const row of left)
      await query
        .deleteFrom('orgUnitAutoAssignees')
        .where('unitId', '=', row.unitId)
        .where('userId', '=', row.userId)
        .execute();
    const kept = new Set(
      named
        .filter((row) => !left.includes(row))
        .map((row) => String(row.unitId)),
    );
    const emptied = [...new Set(left.map((row) => String(row.unitId)))].filter(
      (id) => !kept.has(id),
    );
    if (emptied.length)
      await query
        .updateTable('orgUnits')
        .set({ intakeMode: 'dispatch', intakeAutoMode: null })
        .where('id', 'in', emptied)
        .where('intakeMode', '=', 'auto')
        .execute();
    const state = await query
      .selectFrom('orgState')
      .select(['version'])
      .where('id', '=', 1)
      .execute<{ version: unknown }>();
    if (state.length)
      await query
        .updateTable('orgState')
        .set({ version: Number(state[0].version) + 1 })
        .where('id', '=', 1)
        .execute();
  },
});

export default migration;
