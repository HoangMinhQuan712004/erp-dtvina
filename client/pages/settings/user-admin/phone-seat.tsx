/** Phòng, Vị trí, Vai trò above the tabs of a profile on a phone (mock `mo-dt-mot-nguoi`), changed in place. */
import type { ReactElement } from 'react';

import { useSettingsData } from '../hooks.js';
import { useUserCells } from './cells.js';
import type { ErpUser, OrgUserUnits } from './model.js';

export function PhoneSeat({
  user,
  onSaved,
}: {
  readonly user: ErpUser;
  readonly onSaved: () => void;
}): ReactElement {
  // The profile's account carries no unit: read where the person sits.
  const seat = useSettingsData<{ data: OrgUserUnits }>(
    `org/users/${encodeURIComponent(user.id)}`,
  );
  const cells = useUserCells(() => {
    onSaved();
    seat.reload();
  });
  const units = seat.data?.data;
  const main = units?.units.find((unit) => unit.id === units.primaryUnitId);
  return (
    <>
      <dl className='w-full divide-y rounded-lg border px-3'>
        {cells
          .fields({
            ...user,
            primaryUnit: main ?? null,
            position: units?.position ?? null,
          })
          .map((field) => (
            <div
              key={field.label}
              className='grid grid-cols-[5.5rem_1fr] items-center py-1'
            >
              <dt className='text-13 text-muted-foreground'>{field.label}</dt>
              <dd className='min-w-0 text-14 text-foreground'>{field.cell}</dd>
            </div>
          ))}
      </dl>
      {cells.bar}
    </>
  );
}
