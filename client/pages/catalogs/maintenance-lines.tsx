import { Users, Wrench } from 'lucide-react';

import type { CustomCell, LinesSpec } from './lines-editor.js';
import { personCell } from './maintenance-people.js';
import { RoleControl, RoleText } from './maintenance-role.js';

/**
 * The line tables of the asset maintenance (maintenance_team_member.json, asset_maintenance_task.json).
 * `maintenance_role` is a Link to Role: the cell is the role picker the accounting settings use, and read it shows the role's title.
 */

/** `maintenance_role` is a Link to Role: the role picker the accounting settings use; read, the role's title. */
const ROLE_CELL: CustomCell = {
  control: (context) => (
    <RoleControl
      id={context.id}
      label={context.label}
      value={context.value}
      disabled={context.disabled}
      onChange={context.onChange}
    />
  ),
  text: (value) => <RoleText value={value} />,
};

/** maintenance_team_member.json: the person and the role they have in the team. */
export const TEAM_MEMBERS_SPEC: LinesSpec = {
  tableFrom: 560,
  emptyIcon: Users,
  custom: {
    teamMember: personCell(
      'documents/maintenanceTeam/options/maintenanceManager',
    ),
    maintenanceRole: ROLE_CELL,
  },
  cells: [
    { fields: ['teamMember'], width: 'minmax(0,1fr)', need: 14, main: true },
    {
      fields: ['maintenanceRole'],
      width: 'minmax(0,1fr)',
      need: 14,
      main: true,
    },
  ],
};

/**
 * asset_maintenance_task.json: what is done, how often and by whom. The next due date and the last completion are the log's to move
 * (`read_only` in ERPNext until a log completes), so they sit after the fields a person fills.
 */
export const MAINTENANCE_TASKS_SPEC: LinesSpec = {
  tableFrom: 1180,
  collapse: true,
  emptyIcon: Wrench,
  custom: {
    assignTo: personCell(
      'documents/assetMaintenance/options/maintenanceManager',
    ),
  },
  newLine: {
    maintenanceStatus: 'planned',
    maintenanceType: 'preventiveMaintenance',
    periodicity: 'monthly',
  },
  cells: [
    {
      fields: ['maintenanceTask'],
      width: 'minmax(0,1fr)',
      need: 14,
      main: true,
    },
    { fields: ['maintenanceType'], width: '11rem', need: 11, drop: 3 },
    { fields: ['periodicity'], width: '9rem', need: 9, main: true },
    { fields: ['startDate'], width: '9.5rem', need: 9.5, main: true },
    { fields: ['endDate'], width: '9.5rem', need: 9.5, drop: 2 },
    { fields: ['assignTo'], width: '13rem', need: 13, main: true },
    { fields: ['nextDueDate'], width: '9.5rem', need: 9.5, drop: 1 },
    { fields: ['maintenanceStatus'], width: '8rem', need: 8, drop: 4 },
    { fields: ['certificateRequired'], width: '7rem', need: 7, drop: 5 },
    { fields: ['description'], width: '14rem', need: 14, drop: 6 },
  ],
};
