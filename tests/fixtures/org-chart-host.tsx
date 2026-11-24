import { useCallback, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { useListData } from '../../client/hooks/use-list-data';
import { TabBody } from '../../client/components/list-detail/index';
import { OrgChart } from '../../client/pages/settings/organization/chart/index';
import {
  UnitChildren,
  UnitIntake,
  UnitOverview,
} from '../../client/pages/settings/organization/overview/index';
import type { OrgUnitRow } from '../../client/pages/settings/organization/model';

// Stands in for the page shell of session T-C1 (organization-ui.md, "Đường nối giữa T-C1 và T-C2"): URL parameters,
// the selected unit, the tree beside the chart (a plain list here) and the callbacks. Labels are fixture text.
export default function OrgChartHost(): ReactElement {
  const units = useListData<{ data: OrgUnitRow[] }>('org/units');
  const [params, setParams] = useSearchParams();
  const [listShown, setListShown] = useState(false);
  const [opened, setOpened] = useState('');
  const go = useCallback(
    (patch: Record<string, string | null>) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch))
            if (value === null) next.delete(key);
            else next.set(key, value);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const rows = units.data?.data;
  if (!rows) return <p>…</p>;
  const selectedId = params.get('u');
  const tab = params.get('tab');
  // `tab=overview|children|work` mounts one tab of the unit `u` the way the page's detail does; `ro=1` reads only.
  if (tab) {
    const unit = rows.find((row) => row.id === selectedId) ?? rows[0];
    if (!unit) return <p>…</p>;
    const canEdit = params.get('ro') !== '1';
    return (
      <div
        className='flex h-[calc(100dvh-4rem)] min-h-0 flex-col'
        data-testid='host'
      >
        <TabBody>
          {tab === 'children' ? (
            <UnitChildren
              unit={unit}
              units={rows}
              canEdit={canEdit}
              params={params}
              go={go}
              onSelect={(id) => go({ u: id })}
              onMove={(ids) => setOpened(`move ${ids.join(' ')}`)}
              onArchive={(ids) => setOpened(`archive ${ids.join(' ')}`)}
              onCreate={(id) => setOpened(`create ${id}`)}
            />
          ) : tab === 'work' ? (
            <UnitIntake
              unitId={unit.id}
              unitTitle={unit.title}
              canEdit={canEdit && unit.active}
            />
          ) : (
            <UnitOverview
              unitId={unit.id}
              canEdit={canEdit}
              onGo={(next) => setOpened(JSON.stringify(next))}
              onSelect={(id) => go({ u: id })}
              onPerson={(id) => setOpened(`person ${id}`)}
            />
          )}
        </TabBody>
        <output data-testid='opened' className='sr-only'>
          {opened}
        </output>
      </div>
    );
  }
  return (
    <div className='flex h-[calc(100dvh-4rem)] min-h-0' data-testid='host'>
      {listShown ? (
        <ul
          className='w-64 shrink-0 overflow-auto border-r text-sm'
          data-testid='tree'
        >
          {rows
            .filter((row) => row.effective)
            .slice(0, 200)
            .map((row) => (
              <li key={row.id}>
                <button
                  type='button'
                  className='w-full truncate px-2 py-1 text-left data-[on=true]:bg-accent'
                  data-on={row.id === selectedId}
                  onClick={() => go({ u: row.id })}
                >
                  {row.title}
                </button>
              </li>
            ))}
        </ul>
      ) : null}
      <div className='flex min-w-0 flex-1 flex-col'>
        <OrgChart
          units={rows}
          selectedId={selectedId}
          params={params}
          go={go}
          showArchived={params.get('arch') === '1'}
          listShown={listShown}
          onToggleList={() => setListShown((value) => !value)}
          onSelect={(id) => go({ u: id })}
          onOpen={(id, tab) => setOpened(`${id} ${tab}`)}
          onClose={() => setOpened('closed')}
        />
        <output data-testid='opened' className='sr-only'>
          {opened}
        </output>
      </div>
    </div>
  );
}
