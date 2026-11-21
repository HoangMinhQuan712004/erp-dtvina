import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArchiveIcon,
  ArrowLeftIcon,
  Building2Icon,
  ChevronRightIcon,
  CrownIcon,
  NetworkIcon,
  PencilIcon,
  PlusIcon,
  UserRoundPlusIcon,
  UsersRoundIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';

import {
  ancestorsOf,
  DETAIL_TABS,
  type DetailTab,
  totalMembers,
  unitTone,
  type OrgPerson,
  type OrgTree,
  type OrgUnitRow,
} from './model.js';
import type { UnitActions } from './unit-actions.js';
import { UnitIntakeTab } from './unit-intake.js';
import { UnitMembers } from './unit-members.js';
import { UnitMenu } from './unit-menu.js';
import { UnitRoles } from './unit-roles.js';

/**
 * The selected unit as a page to read (Organization redo 2026-11-21, UX review F13 and F15): who leads it, how many
 * people it holds with and without its sub-units, its sub-units, its members and its roles. Editing opens the form
 * ("Edit"); a viewer who may only read sees this same page with no edit controls rather than a greyed-out form.
 */
export function UnitDetail({
  unit,
  tree,
  tab,
  onTab,
  onSelect,
  onBack,
  canUpdate,
  canAssignRoles,
  actions,
  reload,
}: {
  readonly unit: OrgUnitRow;
  readonly tree: OrgTree;
  readonly tab: DetailTab;
  readonly onTab: (tab: DetailTab) => void;
  readonly onSelect: (id: string) => void;
  /** A phone shows the detail in place of the tree; this goes back to it. */
  readonly onBack?: () => void;
  readonly canUpdate: boolean;
  /** "Người dùng: gán vai trò": shows the Roles tab and allows changing it (organization.md). */
  readonly canAssignRoles: boolean;
  readonly actions: UnitActions;
  readonly reload: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const tone = unitTone(tree, unit.id);
  const children = tree.children.get(unit.id) ?? [];
  const activeChildren = children.filter((child) => child.effective);
  const total = totalMembers(tree, unit.id);
  const ancestors = ancestorsOf(tree, unit.id).reverse();
  const tabs = DETAIL_TABS.filter((item) => item !== 'roles' || canAssignRoles);
  const shownTab = tabs.includes(tab) ? tab : 'overview';

  return (
    <div className='@container flex min-w-0 flex-col gap-4'>
      {onBack ? (
        // A phone shows one pane at a time (F26); the browser's back also returns, as picking a unit pushed history.
        <Button
          variant='ghost'
          size='sm'
          className='-ml-2 self-start'
          onClick={onBack}
        >
          <ArrowLeftIcon />
          {t('org.detail.backToTree')}
        </Button>
      ) : null}
      <header className='flex min-w-0 items-start gap-3'>
        <IconTile icon={Building2Icon} tone={tone} size={40} />
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          {ancestors.length ? (
            <nav
              aria-label={t('org.detail.path')}
              className='flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground'
            >
              {ancestors.map((id) => (
                <span
                  key={id}
                  className='inline-flex min-w-0 items-center gap-1'
                >
                  <Button
                    variant='link'
                    size='xs'
                    className='h-auto max-w-40 p-0 text-muted-foreground hover:text-foreground'
                    onClick={() => onSelect(id)}
                  >
                    <span className='truncate'>
                      {tree.byId.get(id)?.title ?? id}
                    </span>
                  </Button>
                  <ChevronRightIcon aria-hidden className='size-3 shrink-0' />
                </span>
              ))}
            </nav>
          ) : null}
          <h2 className='font-heading text-xl leading-7 font-semibold tracking-tight break-words'>
            {unit.title}
          </h2>
          <div className='flex flex-wrap items-center gap-2 text-sm'>
            <span className='rounded-[calc(var(--radius)*0.45)] border px-1.5 font-mono text-xs leading-5 text-muted-foreground'>
              {unit.id}
            </span>
            {!unit.effective ? (
              <StatusBadge tone='neutral' size='sm'>
                {t('org.status.archived')}
              </StatusBadge>
            ) : unit.head === null ? (
              <StatusBadge tone='warning' size='sm'>
                {t('org.status.noHead')}
              </StatusBadge>
            ) : null}
          </div>
        </div>
        {canUpdate ? (
          <div className='flex shrink-0 items-center gap-1'>
            <Button
              variant='outline'
              size='sm'
              onClick={() => actions.edit(unit.id)}
            >
              <PencilIcon />
              {t('org.actions.edit')}
            </Button>
            <UnitMenu
              label={t('org.actions.menuFor', { name: unit.title })}
              actions={actions
                .menuFor(unit)
                .filter((action) => action.key !== 'edit')}
            />
          </div>
        ) : null}
      </header>

      {!unit.effective ? (
        <Alert>
          <ArchiveIcon />
          <AlertDescription className='flex flex-wrap items-center justify-between gap-2'>
            <span>
              {unit.active
                ? t('org.detail.archivedAbove')
                : t('org.detail.archivedSelf')}
            </span>
            {canUpdate && !unit.active ? (
              <Button
                variant='outline'
                size='sm'
                onClick={() => void actions.restore([unit])}
              >
                {t('org.actions.restore')}
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <dl className='grid grid-cols-2 gap-2 @xl:grid-cols-4'>
        <Figure label={t('org.detail.direct')} value={unit.memberCount} />
        <Figure
          label={t('org.detail.total')}
          value={total}
          hint={t('org.detail.totalHint')}
        />
        <Figure
          label={t('org.detail.children')}
          value={activeChildren.length}
        />
        <Figure label={t('org.detail.deputies')} value={unit.deputies.length} />
      </dl>

      <Tabs value={shownTab} onValueChange={(next) => onTab(next as DetailTab)}>
        <TabsList variant='line'>
          {tabs.map((item) => (
            <TabsTrigger key={item} value={item}>
              {t(`org.tabs.${item}`)}
              {item === 'members' ? (
                <span className='ml-1 text-xs text-muted-foreground tabular-nums'>
                  {unit.memberCount}
                </span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value='overview' className='flex flex-col gap-4 pt-4'>
          <Block icon={CrownIcon} tone={tone} title={t('org.detail.leaders')}>
            <div className='grid gap-2 @xl:grid-cols-2'>
              {unit.head ? (
                <PersonCard
                  person={unit.head}
                  role={t('org.detail.headRole')}
                />
              ) : (
                <div className='flex items-center gap-3 rounded-lg border border-dashed p-3'>
                  <span className='flex size-10 shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground'>
                    <UserRoundPlusIcon className='size-5' aria-hidden />
                  </span>
                  <span className='flex min-w-0 flex-1 flex-col'>
                    <span className='font-medium'>
                      {t('org.detail.noHead')}
                    </span>
                    <span className='text-xs text-muted-foreground'>
                      {t('org.detail.noHeadHint')}
                    </span>
                  </span>
                  {canUpdate && unit.active ? (
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={() => actions.edit(unit.id, 'head')}
                    >
                      {t('org.detail.pickHead')}
                    </Button>
                  ) : null}
                </div>
              )}
              {unit.deputies.map((person) => (
                <PersonCard
                  key={person.id}
                  person={person}
                  role={t('org.detail.deputyRole')}
                />
              ))}
            </div>
          </Block>
          <Block
            icon={NetworkIcon}
            tone={tone}
            title={t('org.detail.subUnits')}
            count={activeChildren.length}
            action={
              canUpdate && unit.active ? (
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => actions.create(unit.id)}
                >
                  <PlusIcon />
                  {t('org.actions.addChild')}
                </Button>
              ) : undefined
            }
          >
            {children.length ? (
              <ul className='flex flex-col'>
                {children.map((child) => (
                  <li
                    key={child.id}
                    // The whole row opens the unit: the link's ::before covers it, so a finger gets 44px or more.
                    className='relative flex min-h-11 items-center gap-3 border-b py-1.5 last:border-b-0 hover:bg-muted/40'
                  >
                    <IconTile icon={Building2Icon} tone={tone} size={24} />
                    <span className='flex min-w-0 flex-1 flex-col'>
                      <RecordLink
                        to={{ search: `?unit=${encodeURIComponent(child.id)}` }}
                        className={cn(
                          'static! line-clamp-2 break-words before:absolute before:inset-0 before:content-[""] pointer-coarse:after:hidden!',
                          !child.effective && 'text-muted-foreground',
                        )}
                        onClick={(event) => {
                          event.preventDefault();
                          onSelect(child.id);
                        }}
                      >
                        {child.title}
                      </RecordLink>
                      <span className='flex items-center gap-2 text-xs text-muted-foreground'>
                        <span className='font-mono'>{child.id}</span>
                        {!child.effective ? (
                          <StatusBadge tone='neutral' size='sm'>
                            {t('org.status.archived')}
                          </StatusBadge>
                        ) : child.head ? (
                          <span className='truncate'>
                            {t('org.tree.headName', { name: child.head.name })}
                          </span>
                        ) : (
                          <StatusBadge tone='warning' size='sm'>
                            {t('org.status.noHead')}
                          </StatusBadge>
                        )}
                      </span>
                    </span>
                    <span className='flex shrink-0 items-center gap-1 text-sm text-muted-foreground tabular-nums'>
                      <UsersRoundIcon className='size-3.5' aria-hidden />
                      {t('org.detail.childFigures', {
                        direct: child.memberCount,
                        total: totalMembers(tree, child.id),
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className='text-sm text-muted-foreground'>
                {t('org.detail.noSubUnits')}
              </p>
            )}
          </Block>
        </TabsContent>
        <TabsContent value='members' className='pt-4'>
          {shownTab === 'members' ? (
            <UnitMembers
              key={unit.id}
              unit={unit}
              canUpdate={canUpdate && unit.active}
              hasSubUnits={children.length > 0}
              onChanged={reload}
            />
          ) : null}
        </TabsContent>
        {canAssignRoles ? (
          <TabsContent value='roles' className='pt-4'>
            {shownTab === 'roles' ? (
              <UnitRoles key={unit.id} unit={unit} />
            ) : null}
          </TabsContent>
        ) : null}
        <TabsContent value='work' className='pt-4'>
          {shownTab === 'work' ? (
            <UnitIntakeTab
              key={unit.id}
              unit={unit}
              canUpdate={canUpdate && unit.active}
            />
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** One figure of the unit: a label over a large tabular number. */
function Figure({
  label,
  value,
  hint,
}: {
  readonly label: string;
  readonly value: number;
  readonly hint?: string;
}): ReactElement {
  return (
    <div
      className='flex flex-col gap-0.5 rounded-lg border px-3 py-2'
      title={hint}
    >
      <dt className='truncate text-xs text-muted-foreground'>{label}</dt>
      <dd className='font-heading text-xl leading-7 font-semibold tabular-nums'>
        {value}
      </dd>
    </div>
  );
}

/** A block of the detail: framed on all four sides, its title with a 24px tile (visual-language.md, "Thẻ khối"). */
function Block({
  icon,
  tone,
  title,
  count,
  action,
  children,
}: {
  readonly icon: Parameters<typeof IconTile>[0]['icon'];
  readonly tone: Parameters<typeof IconTile>[0]['tone'];
  readonly title: string;
  readonly count?: number;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-3 rounded-xl border p-3 sm:p-4'>
      <div className='flex items-center gap-2'>
        <IconTile icon={icon} tone={tone} size={24} />
        <h3 className='flex-1 text-sm font-semibold'>
          {title}
          {count !== undefined ? (
            <span className='ml-1.5 font-normal text-muted-foreground tabular-nums'>
              {count}
            </span>
          ) : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A head or a deputy: avatar, name, what they are here. */
function PersonCard({
  person,
  role,
}: {
  readonly person: OrgPerson;
  readonly role: string;
}): ReactElement {
  const canReadUsers = useCan({
    resource: { type: 'user', id: '*' },
    action: 'read',
  }).can;
  return (
    <div className='flex min-w-0 items-center gap-3 rounded-lg border p-3'>
      <PersonAvatar id={person.id} name={person.name} size={40} decorative />
      <span className='flex min-w-0 flex-col'>
        {canReadUsers ? (
          <RecordLink
            to={`/settings/users/${encodeURIComponent(person.id)}`}
            className='truncate'
          >
            {person.name}
          </RecordLink>
        ) : (
          <span className='truncate font-medium'>{person.name}</span>
        )}
        <span className='text-xs text-muted-foreground'>{role}</span>
      </span>
    </div>
  );
}

/** Shown in the detail pane before a unit is picked, or when the address names one that is gone. */
export function NoUnitSelected({
  missing,
}: {
  readonly missing: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={NetworkIcon}
      tone='teal'
      title={missing ? t('org.detail.missingTitle') : t('org.detail.pickTitle')}
      description={missing ? t('org.notFound') : t('org.pick')}
    />
  );
}
