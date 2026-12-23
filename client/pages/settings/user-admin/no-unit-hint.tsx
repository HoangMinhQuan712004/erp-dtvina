import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangle, X } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { usePhone } from '#components/list-toolbar/use-phone';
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
  compact = false,
}: {
  readonly summary: UsersSummary | undefined;
  readonly onChanged: () => void;
  /** One button and no banner (`fullEntry` off). */
  readonly compact?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const phone = usePhone();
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
      {compact ? (
        <Button
          variant='outline'
          className='self-start border-(--status-warning)/40 bg-(--status-warning-background)'
          onClick={() => setPlacing(true)}
        >
          <AlertTriangle aria-hidden className='text-(--status-warning)' />
          {t('shortForms.userCells.noRoom', { count })}
        </Button>
      ) : (
        <section
          aria-label={t('usersRedo.hint.eyebrow')}
          data-slot='users-no-unit-hint'
          // Density rule (components.md "Mật độ"): one line of text and the buttons, about 56px high.
          className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2'
        >
          <AlertTriangle
            aria-hidden
            className='size-4 shrink-0 text-(--status-warning)'
          />
          {/* On a phone one short sentence and one button; the long sentence is for tablets and up (owner, 2026-12-13). */}
          <div className='flex min-w-0 flex-1 basis-40 flex-col sm:basis-60'>
            <h2 className='text-14 font-semibold'>
              {phone
                ? t('usersRedo.hint.noUnitShort', { count })
                : t('usersRedo.hint.noUnitTitle', { count })}
            </h2>
            {phone ? null : (
              <p className='text-12 text-muted-foreground'>
                {t('usersRedo.hint.noUnitBody', { names })}
              </p>
            )}
          </div>
          <div className='flex shrink-0 items-center gap-2'>
            <Button onClick={() => setPlacing(true)}>
              {phone
                ? t('usersRedo.hint.noUnitActionShort')
                : t(
                    capped
                      ? 'usersRedo.hint.noUnitActionFirst'
                      : 'usersRedo.hint.noUnitAction',
                    { count: rows.length },
                  )}
            </Button>
            <Button
              variant='outline'
              className={
                phone ? 'size-9 px-0 pointer-coarse:size-11' : undefined
              }
              aria-label={t('usersRedo.hint.later')}
              onClick={() => {
                try {
                  window.sessionStorage.setItem(LATER_KEY, '1');
                } catch {
                  // Private window: it only lasts until the page reloads.
                }
                setLater(true);
              }}
            >
              {phone ? <X aria-hidden /> : t('usersRedo.hint.later')}
            </Button>
          </div>
        </section>
      )}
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
