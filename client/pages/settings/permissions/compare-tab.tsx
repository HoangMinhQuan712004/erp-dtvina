import { useTranslation } from '@nocobase/i18n/client';
import { Check, Minus, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import { Fragment, useId, useMemo, useState, type ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { TONE_CLASSES } from '#components/tone';
import { Button } from '#components/ui/button';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import { cn } from '#lib/utils';

import { useSettingsData } from '../hooks.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import {
  useActionLabel,
  useAdminItems,
  useAdminLabel,
  useCatalog,
  useRoles,
  useTitle,
  roleTone,
} from './data.js';
import type { PageControls } from './index.js';
import {
  accessOf,
  adminActions,
  SCOPE_LABEL,
  subsystemsOf,
  type RoleMatrix,
  type Title,
} from './model.js';

interface CompareRole {
  readonly key: string;
  readonly title: Title;
  readonly unrestricted: boolean;
  readonly matrix: RoleMatrix;
}

interface CompareRow {
  readonly key: string;
  readonly label: string;
  readonly highRisk: boolean;
  /** Per role: '' for none, otherwise the words for what the role holds. */
  readonly cells: readonly string[];
}

interface CompareSection {
  readonly key: string;
  readonly title: string;
  readonly rows: readonly CompareRow[];
}

const MIN = 2;
const MAX = 4;

/**
 * So sánh vai trò (UX review F19): two to four roles chosen as chips (`?compare=a,b`), side by side, one row per
 * permission: document types by subsystem when there are any, then every administration item, the user accounts
 * first. A cell says what the role holds in words with an icon; nothing is a dash, never a colour alone. A role that
 * bypasses every check reads "Toàn quyền" in every row. On phones each permission is a block listing the roles.
 */
export function CompareTab({ params, go }: PageControls): ReactElement {
  const { t } = useTranslation();
  const title = useTitle();
  const label = useActionLabel();
  const id = useId();
  const roles = useRoles();
  const catalog = useCatalog();
  const admin = useAdminItems();
  const adminLabel = useAdminLabel(admin.items);
  const [onlyDifferent, setOnlyDifferent] = useState(false);
  const [onlyHighRisk, setOnlyHighRisk] = useState(false);
  const list = roles.data?.data ?? [];
  const requested = (params.get('compare') ?? '')
    .split(',')
    .filter((key) => list.some((role) => role.key === key))
    .slice(0, MAX);
  // Without a choice, the first roles that are not privileged: comparing with "everything" says little.
  // A link left with one valid key (the other role deleted, or edited by hand) is completed the same way instead of
  // waiting forever for a comparison that is never requested (acceptance review 2026-11-21).
  const chosen =
    requested.length >= MIN
      ? requested
      : [
          ...requested,
          ...[
            ...list.filter((role) => !role.unrestricted),
            ...list.filter((role) => role.unrestricted),
          ]
            .map((role) => role.key)
            .filter((key) => !requested.includes(key)),
        ].slice(0, MIN);
  const keys = chosen.join(',');
  const compared = useSettingsData<{ data: CompareRole[] }>(
    `erp/permissions/compare?keys=${encodeURIComponent(keys)}`,
    { active: chosen.length >= MIN },
  );
  const setChosen = (next: string[]) =>
    go({ compare: next.length ? next.join(',') : undefined }, true);

  const columns = useMemo(() => {
    const byKey = new Map(
      (compared.data?.data ?? []).map((role) => [role.key, role]),
    );
    return chosen
      .map((key) => byKey.get(key))
      .filter((role): role is CompareRole => Boolean(role));
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- `keys` is the identity of `chosen`
  }, [compared.data, keys]);

  const sections = useMemo<CompareSection[]>(() => {
    if (!catalog.data) return [];
    const full = t('permissionAdmin.matrix.level.full');
    const documents = subsystemsOf(catalog.data.data).flatMap((subsystem) =>
      subsystem.types.map((type) => ({
        key: `doc:${type.key}`,
        title: t(type.title, { defaultValue: type.title }),
        rows: [
          ...type.actions.map((action) => ({
            key: `${type.key}:${action.name}`,
            label: label(type, action.name),
            highRisk: action.highRisk,
            cells: columns.map((role) => {
              if (role.unrestricted) return full;
              const access = accessOf(role.matrix, type.key);
              if (!access.actions.includes(action.name)) return '';
              return action.name === 'create' || !access.scope
                ? full
                : t(SCOPE_LABEL[access.scope]);
            }),
          })),
          ...type.groups.map((group) => ({
            key: `${type.key}:group:${group.key}`,
            label: t(group.title, { defaultValue: group.title }),
            highRisk: group.highRisk,
            cells: columns.map((role) => {
              if (role.unrestricted) return full;
              const level = accessOf(role.matrix, type.key).groups[group.key];
              return level ? t(`docs.groupLevels.${level}`) : '';
            }),
          })),
        ],
      })),
    );
    const highRisk = new Set(
      catalog.data.data.userAccounts?.actions
        .filter((action) => action.highRisk)
        .map((action) => action.name) ?? [],
    );
    const administration = admin.items.map((item) => ({
      key: `admin:${item.resource.type}:${item.resource.id}`,
      title:
        adminLabel(item.resource) ??
        t('permissionAdmin.users.sheet.otherAdmin'),
      rows: item.actions.map((action) => ({
        key: `${item.resource.type}:${item.resource.id}:${action.name}`,
        label: adminLabel(item.resource, action.name) ?? action.name,
        highRisk:
          item.resource.type === 'user' ? highRisk.has(action.name) : false,
        cells: columns.map((role) =>
          role.unrestricted ||
          adminActions(
            role.matrix,
            item.resource.type,
            item.resource.id,
          ).includes(action.name)
            ? full
            : '',
        ),
      })),
    }));
    return [...documents, ...administration];
  }, [admin.items, adminLabel, catalog.data, columns, label, t]);

  const error = roles.error ?? catalog.error ?? admin.error;
  if (error) return <SettingsError error={error} retry={roles.reload} />;
  if (!roles.data || !catalog.data) return <SettingsLoading />;
  if (list.length < MIN)
    return (
      <EmptyState
        icon={ShieldCheck}
        tone='violet'
        title={t('permissionAdmin.compare.needTwoTitle')}
        description={t('permissionAdmin.compare.needTwo')}
      />
    );

  const shown = sections
    .map((section) => ({
      ...section,
      rows: section.rows.filter(
        (row) =>
          (!onlyHighRisk || row.highRisk) &&
          (!onlyDifferent || new Set(row.cells).size > 1),
      ),
    }))
    .filter((section) => section.rows.length);

  return (
    <div className='flex flex-col gap-4'>
      <fieldset className='flex flex-col gap-2'>
        <legend className='mb-2 text-sm font-medium'>
          {t('permissionAdmin.compare.pick', { min: MIN, max: MAX })}
        </legend>
        <div className='flex flex-wrap gap-1.5'>
          {list.map((role) => {
            const on = chosen.includes(role.key);
            const full = !on && chosen.length >= MAX;
            const tone = TONE_CLASSES[roleTone(role)];
            return (
              <button
                key={role.key}
                type='button'
                // The shared coarse-pointer rule gives every `button` slot its 44px height.
                data-slot='button'
                aria-pressed={on}
                disabled={full}
                aria-disabled={on && chosen.length <= MIN ? true : undefined}
                title={
                  full
                    ? t('permissionAdmin.compare.max', { max: MAX })
                    : on && chosen.length <= MIN
                      ? t('permissionAdmin.compare.min', { min: MIN })
                      : undefined
                }
                onClick={() =>
                  !(on && chosen.length <= MIN) &&
                  setChosen(
                    on
                      ? chosen.filter((key) => key !== role.key)
                      : [...chosen, role.key],
                  )
                }
                className={cn(
                  'inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
                  on ? tone.soft : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {on ? <Check aria-hidden className='size-3.5' /> : null}
                {title(role.title, role.key)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className='flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center'>
        <div className='flex items-center gap-2'>
          <Switch
            id={`${id}-diff`}
            checked={onlyDifferent}
            onCheckedChange={setOnlyDifferent}
          />
          <Label htmlFor={`${id}-diff`} className='font-normal'>
            {t('permissionAdmin.compare.onlyDifferent')}
          </Label>
        </div>
        <div className='flex items-center gap-2'>
          <Switch
            id={`${id}-risk`}
            checked={onlyHighRisk}
            onCheckedChange={setOnlyHighRisk}
          />
          <Label htmlFor={`${id}-risk`} className='font-normal'>
            {t('permissionAdmin.compare.onlyHighRisk')}
          </Label>
        </div>
        {requested.length ? (
          <Button
            variant='ghost'
            size='sm'
            className='sm:ml-auto'
            onClick={() => setChosen([])}
          >
            <X />
            {t('permissionAdmin.compare.reset')}
          </Button>
        ) : null}
      </div>
      {compared.error ? (
        <SettingsError error={compared.error} retry={compared.reload} />
      ) : !compared.data ? (
        <SettingsLoading />
      ) : shown.length ? (
        <>
          {/* Phones: one block per permission, each role on its own line, so nothing scrolls sideways. */}
          <div className='flex flex-col gap-4 sm:hidden'>
            {shown.map((section) => (
              <section key={section.key} className='flex flex-col gap-2'>
                <h3 className='text-sm font-semibold'>{section.title}</h3>
                <ul className='flex flex-col divide-y rounded-lg border'>
                  {section.rows.map((row) => (
                    <li
                      key={row.key}
                      className='flex flex-col gap-1.5 p-3 text-sm'
                    >
                      <span className='inline-flex items-center gap-1 font-medium'>
                        {row.label}
                        {row.highRisk ? (
                          <>
                            <TriangleAlert
                              aria-hidden
                              className='size-3.5 text-(--status-warning)'
                            />
                            <span className='sr-only'>
                              {t('permissionAdmin.matrix.highRisk')}
                            </span>
                          </>
                        ) : null}
                      </span>
                      <dl className='grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1'>
                        {row.cells.map((value, cell) => (
                          <Fragment key={columns[cell].key}>
                            <dt className='text-muted-foreground'>
                              {title(columns[cell].title, columns[cell].key)}
                            </dt>
                            <dd className='inline-flex items-center justify-end gap-1'>
                              {value ? (
                                <>
                                  <Check aria-hidden className='size-3.5' />
                                  {value}
                                </>
                              ) : (
                                <span className='inline-flex items-center gap-1 text-muted-foreground'>
                                  <Minus aria-hidden className='size-3.5' />
                                  {t('permissionAdmin.matrix.level.none')}
                                </span>
                              )}
                            </dd>
                          </Fragment>
                        ))}
                      </dl>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className='hidden overflow-x-auto rounded-lg border sm:block'>
            <table className='w-full min-w-max text-sm'>
              <thead className='bg-muted/50'>
                <tr>
                  <th
                    scope='col'
                    className='sticky left-0 bg-muted p-2 text-left font-medium'
                  >
                    {t('permissionAdmin.compare.permission')}
                  </th>
                  {columns.map((role) => (
                    <th
                      key={role.key}
                      scope='col'
                      className='p-2 text-left font-medium'
                    >
                      <Button
                        variant='link'
                        size='sm'
                        className='px-0'
                        aria-label={t('permissionAdmin.compare.open', {
                          role: title(role.title, role.key),
                        })}
                        onClick={() =>
                          go({
                            tab: undefined,
                            role: role.key,
                            compare: undefined,
                            sub: undefined,
                          })
                        }
                      >
                        {title(role.title, role.key)}
                      </Button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((section) => (
                  <Fragment key={section.key}>
                    <tr className='border-t bg-muted/30'>
                      <th
                        scope='rowgroup'
                        colSpan={columns.length + 1}
                        className='sticky left-0 p-2 text-left font-semibold'
                      >
                        {section.title}
                      </th>
                    </tr>
                    {section.rows.map((row) => (
                      <tr key={row.key} className='border-t'>
                        <th
                          scope='row'
                          className='sticky left-0 bg-background p-2 pl-4 text-left font-normal'
                        >
                          <span className='inline-flex items-center gap-1'>
                            {row.label}
                            {row.highRisk ? (
                              <>
                                <TriangleAlert
                                  aria-hidden
                                  className='size-3.5 text-(--status-warning)'
                                />
                                <span className='sr-only'>
                                  {t('permissionAdmin.matrix.highRisk')}
                                </span>
                              </>
                            ) : null}
                          </span>
                        </th>
                        {row.cells.map((value, cell) => (
                          <td key={columns[cell].key} className='p-2'>
                            {value ? (
                              <span className='inline-flex items-center gap-1'>
                                <Check aria-hidden className='size-3.5' />
                                {value}
                              </span>
                            ) : (
                              <span className='text-muted-foreground'>
                                <Minus aria-hidden className='size-3.5' />
                                <span className='sr-only'>
                                  {t('permissionAdmin.matrix.level.none')}
                                </span>
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('permissionAdmin.compare.noRows')}
        </p>
      )}
    </div>
  );
}
