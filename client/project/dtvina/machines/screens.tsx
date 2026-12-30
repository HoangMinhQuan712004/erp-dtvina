import type { ReactElement } from 'react';

import { REPAIR_SCREEN } from '../../../pages/accounting/assets/adjust-screens.js';
import { ASSET_CARD } from '../../../pages/accounting/assets/list-cards.js';
import { companyNow } from '../../../pages/accounting/assets/movement-fields.js';
import { ASSET_SCREEN } from '../../../pages/accounting/assets/screens.js';
import type { ScreenConfig } from '../../../pages/accounting/doc-screen/types.js';
import {
  changesOf,
  createBody,
  textOf,
} from '../../../pages/catalogs/form-model.js';
import {
  MachineActions,
  MachineWork,
} from '../../../pages/manufacturing/short/machine.js';
import { MachineButtons, MachineNotice } from './machine-panel.js';
import { MachineRepairFields } from './repair-form.js';
import { partsOf, repairBody } from './repair.js';
import { MachineState } from './state.js';

const stateOf = (record: Readonly<Record<string, unknown>>): ReactElement => (
  <MachineState id={textOf(record.id)} status={textOf(record.assetStatus)} />
);

/** A machine is not moved here, and its work is what the card opens on. */
const LEFT_OUT: readonly string[] = ['movements', 'machineWork'];

/** Danh sách máy: the core's card, with the state of the machine, "Báo hỏng" and the orders that wait for it. */
export const MACHINE_SCREEN: ScreenConfig = {
  ...ASSET_SCREEN,
  shortTitleKey: 'dtvMenu.rows.machines',
  extraTabs: (context) =>
    (ASSET_SCREEN.extraTabs?.(context) ?? []).filter(
      ({ value }) => !LEFT_OUT.includes(value),
    ),
  listCells: { ...ASSET_SCREEN.listCells, assetStatus: stateOf },
  cardParts: {
    ...ASSET_CARD,
    body: (record, context) => (
      <>
        {ASSET_CARD.body(record, context)}
        {stateOf(record)}
      </>
    ),
  },
  // "Đang dùng" is said by the page itself.
  stateBadge: (record) =>
    ['draft', 'cancelled', 'submitted'].includes(textOf(record.assetStatus))
      ? null
      : stateOf(record),
  view: ASSET_SCREEN.view && {
    ...ASSET_SCREEN.view,
    tab: {
      labelKey: 'manufacturingShort.machine.tab',
      main: (page) => (
        <div data-slot='view-main'>
          <MachineWork by='asset' id={textOf(page.bundle.record.id)} />
        </div>
      ),
    },
    left: (page, description) => (
      <>
        <MachineNotice id={textOf(page.bundle.record.id)} />
        {ASSET_SCREEN.view?.left(page, description)}
      </>
    ),
  },
  stateActions: (page) => (
    <>
      {page.bundle.record.status === 'draft' ? null : (
        <MachineActions page={page} />
      )}
      <MachineButtons page={page} />
    </>
  ),
};

/** Sửa chữa: the core's paper, which saves the parts taken from the warehouse too. */
export const MACHINE_REPAIR_SCREEN: ScreenConfig = {
  ...REPAIR_SCREEN,
  Fields: MachineRepairFields,
  mainCount: (draft) => partsOf(draft).length,
  initial: () => ({ failureDate: companyNow() }),
  body: (description, draft) =>
    repairBody(createBody(description, draft)) ?? { values: {} },
  changes: (description, base, draft) =>
    repairBody(changesOf(description, base, draft)),
};
