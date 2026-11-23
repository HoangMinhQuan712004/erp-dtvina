import type { OrgUnitRow } from '../../client/pages/settings/organization/model.js';

/**
 * A generated organisation as large as the prototype's (organization-ui.md, mục 6): 436 units seven levels deep, one
 * block of 40 provinces, long names, about 15% archived, some units without a head and some with nobody. Seeded, so
 * every run builds the same tree.
 */
export function bigOrganisation(): OrgUnitRow[] {
  let seed = 7;
  const random = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
  const units: OrgUnitRow[] = [];
  let order = 0;
  const add = (
    parentId: string | null,
    title: string,
    options: { archived?: boolean; parentEffective?: boolean } = {},
  ): OrgUnitRow => {
    order += 1;
    const id = parentId ? `${parentId}.u${order}` : `root`;
    const parentEffective = options.parentEffective ?? true;
    const active = !options.archived;
    const members = random() < 0.12 ? 0 : Math.floor(random() * 30);
    const unit: OrgUnitRow = {
      id,
      title,
      parentId,
      head:
        random() < 0.15
          ? null
          : { id: `h${order}`, name: `Trưởng đơn vị số ${order}` },
      deputies:
        random() < 0.3 ? [{ id: `d${order}`, name: `Phó ${order}` }] : [],
      sortOrder: order * 10,
      active,
      effective: active && parentEffective,
      memberCount: members,
      subtreeMemberCount: members,
      tone: null,
    };
    units.push(unit);
    return unit;
  };
  const root = add(null, 'Tổng công ty Cổ phần Thương mại và Dịch vụ An Phát');
  const blocks = [
    'Khối Kinh doanh',
    'Khối Vận hành',
    'Khối Tài chính',
    'Khối Công nghệ',
    'Khối Nhân sự',
    'Khối Chi nhánh',
  ].map((title) => add(root.id, title));
  // Khối Chi nhánh: 40 provinces, each with two teams.
  const branchBlock = blocks[5] as OrgUnitRow;
  for (let index = 1; index <= 40; index += 1) {
    const province = add(branchBlock.id, `Chi nhánh tỉnh số ${index}`);
    add(province.id, `Tổ bán hàng ${index}`);
    add(province.id, `Tổ giao nhận ${index}`);
  }
  // The other blocks: departments, teams, groups and shifts down to level 7.
  const grow = (parent: OrgUnitRow, depth: number, effective: boolean) => {
    if (depth >= 7 || units.length >= 436) return;
    const count = depth === 2 ? 6 : depth === 3 ? 3 : 2;
    for (let index = 0; index < count && units.length < 436; index += 1) {
      const archived = depth >= 3 && random() < 0.12;
      const child = add(
        parent.id,
        `${['Phòng', 'Bộ phận', 'Tổ', 'Nhóm', 'Ca'][depth - 2] ?? 'Nhóm'} ${parent.title.split(' ').slice(-1)[0]}-${index + 1} với tên khá dài`,
        { archived, parentEffective: effective },
      );
      grow(child, depth + 1, child.effective);
    }
  };
  let round = 0;
  while (units.length < 436 && round < 5) {
    for (const block of blocks.slice(0, 5)) grow(block, 2, true);
    round += 1;
  }
  return sumBranches(units);
}

/** People in the unit and below (each unit's members summed: the fixture has nobody in two units). */
function sumBranches(units: OrgUnitRow[]): OrgUnitRow[] {
  const byParent = new Map<string, OrgUnitRow[]>();
  for (const unit of units)
    if (unit.parentId) {
      const list = byParent.get(unit.parentId) ?? [];
      list.push(unit);
      byParent.set(unit.parentId, list);
    }
  const totals = new Map<string, number>();
  const total = (unit: OrgUnitRow): number => {
    const known = totals.get(unit.id);
    if (known !== undefined) return known;
    const sum =
      unit.memberCount +
      (byParent.get(unit.id) ?? []).reduce(
        (acc, child) => acc + total(child),
        0,
      );
    totals.set(unit.id, sum);
    return sum;
  };
  return units.map((unit) => ({ ...unit, subtreeMemberCount: total(unit) }));
}
