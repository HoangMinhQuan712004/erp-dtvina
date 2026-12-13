import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangle } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { buildListPath } from '#hooks/use-list-data';

import { useSettingsData } from '../hooks.js';
import { ORG_SETTINGS, type PeoplePage } from '../organization/model.js';
import { BulkUnitDialog } from './bulk.js';
import type { UsersSummary } from './model.js';

/** The most people one "Xếp N người" opens (the route's page; the rest follow on the next press). */
const HINT_PEOPLE = 50;
const LATER_KEY = 'users.noUnitHint.later';

/** "Để sau" lasts the browser session: the hint comes back with the next visit, never nags within this one. */
function postponed(): boolean {
  try {
    return window.sessionStorage.getItem(LATER_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The one hint of the Users page (03-nguoi-dung-1440.png): the people in no unit, with what that costs them and one
 * button that puts them all in a unit through the same dialog as the bulk "Xếp vào đơn vị" and Tổ chức's. Said only to
 * someone who may place people (`settings:org.units` update); it names the first two, counts the rest, and is absent
 * when nobody is unplaced or while the figures are unknown. The count is the page's own summary (`/erp/users/summary`);
 * the names and ids come from `GET /org/people?noUnit=true`.
 */
export function NoUnitHint({
  summary,
  onChanged,
}: {
  readonly summary: UsersSummary | undefined;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const canPlace = useCan({ resource: ORG_SETTINGS, action: 'update' }).can;
  const [later, setLater] = useState(postponed);
  const [placing, setPlacing] = useState(false);
  const count = summary?.withoutUnit ?? 0;
  const people = useSettingsData<PeoplePage>(
    buildListPath('org/people', { noUnit: 'true', limit: HINT_PEOPLE }),
    canPlace && count > 0 && !later,
  );
  const rows = people.data?.data ?? [];
  if (!canPlace || later || count === 0 || !rows.length) return null;

  // The page holds at most HINT_PEOPLE people; when more are unplaced the dialog says it opens the first ones only.
  const capped = count > rows.length;
  const [first, second] = rows;
  const names =
    count === 1 || !second
      ? t('usersRedo.hint.namesOne', { a: first?.name })
      : count === 2
        ? t('usersRedo.hint.namesTwo', { a: first?.name, b: second.name })
        : t('usersRedo.hint.namesMore', {
            a: first?.name,
            b: second.name,
            count: count - 2,
          });
  return (
    <>
      <section
        aria-label={t('usersRedo.hint.eyebrow')}
        data-slot='users-no-unit-hint'
        className='flex gap-3 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) p-4'
      >
        <AlertTriangle
          aria-hidden
          className='mt-0.5 size-5 shrink-0 text-(--status-warning)'
        />
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <p className='text-xs font-medium text-(--status-warning)'>
            {t('usersRedo.hint.eyebrow')}
          </p>
          <h2 className='text-16 font-semibold'>
            {t('usersRedo.hint.noUnitTitle', { count })}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('usersRedo.hint.noUnitBody', { names })}
          </p>
          <div className='mt-2 flex flex-wrap items-center gap-2'>
            <Button
              className='pointer-coarse:h-11'
              onClick={() => setPlacing(true)}
            >
              {t(
                capped
                  ? 'usersRedo.hint.noUnitActionFirst'
                  : 'usersRedo.hint.noUnitAction',
                { count: rows.length },
              )}
            </Button>
            <Button
              variant='outline'
              className='pointer-coarse:h-11'
              onClick={() => {
                try {
                  window.sessionStorage.setItem(LATER_KEY, '1');
                } catch {
                  // Private window: it only lasts until the page reloads.
                }
                setLater(true);
              }}
            >
              {t('usersRedo.hint.later')}
            </Button>
          </div>
        </div>
      </section>
      <BulkUnitDialog
        leftOut={capped ? count - rows.length : 0}
        people={
          placing
            ? rows.map((person) => ({ id: person.id, name: person.name }))
            : undefined
        }
        onClose={(changed) => {
          setPlacing(false);
          if (changed) {
            people.reload();
            onChanged();
          }
        }}
      />
    </>
  );
}
