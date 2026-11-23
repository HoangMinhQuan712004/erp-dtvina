import { useTranslation } from '@nocobase/i18n/client';
import { Eye, EyeOff, ListChecks, Pencil, TriangleAlert } from 'lucide-react';
import { useId, type ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import {
  levelOf,
  lockedReason,
  SCOPE_LABEL,
  summarize,
  toggleAction,
  withLevel,
  withScope,
  type CatalogType,
  type TypeAccess,
} from './model.js';
import { useActionLabel } from './data.js';

export interface CellProps {
  readonly type: CatalogType;
  readonly access: TypeAccess;
  readonly disabled: boolean;
  readonly onChange: (next: TypeAccess) => void;
}

/** Không / Chỉ xem / Đầy đủ, with Tuỳ chỉnh shown when the actions are a custom set; the popover edits one by one. */
export function AccessCell({
  type,
  access,
  disabled,
  onChange,
}: CellProps): ReactElement {
  const { t } = useTranslation();
  const label = useActionLabel();
  const level = levelOf(type, access);
  const items = [
    { value: 'none', label: t('permissionAdmin.matrix.level.none') },
    { value: 'view', label: t('permissionAdmin.matrix.level.view') },
    { value: 'full', label: t('permissionAdmin.matrix.level.full') },
    ...(level === 'custom'
      ? [{ value: 'custom', label: t('permissionAdmin.matrix.level.custom') }]
      : []),
  ];
  const summary = summarize(
    access.actions.map((name) => label(type, name)),
    3,
  );
  const title = t(type.title, { defaultValue: type.title });
  return (
    <div className='flex min-w-0 flex-col gap-1'>
      <div className='flex items-center gap-1'>
        <Select
          items={items}
          value={level}
          disabled={disabled}
          onValueChange={(next) => {
            if (next === 'none' || next === 'view' || next === 'full')
              onChange(withLevel(type, access, next));
          }}
        >
          <SelectTrigger
            size='sm'
            className='w-32'
            aria-label={t('permissionAdmin.matrix.access')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem
                key={item.value}
                value={item.value}
                disabled={item.value === 'custom'}
              >
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ActionsPopover
          type={type}
          access={access}
          disabled={disabled}
          onChange={onChange}
          trigger={
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={t('permissionAdmin.matrix.editActions', {
                module: title,
              })}
            >
              <ListChecks />
            </Button>
          }
        />
      </div>
      {level === 'custom' ? (
        <span className='text-xs text-muted-foreground'>
          {summary.shown.join(', ')}
          {summary.more
            ? ` ${t('permissionAdmin.matrix.more', { count: summary.more })}`
            : ''}
        </span>
      ) : null}
    </div>
  );
}

/** Every action of the type with its checkbox; a locked one says why in visible text (mobile.md M8.2). */
export function ActionsPopover({
  type,
  access,
  disabled,
  onChange,
  trigger,
  only,
}: CellProps & {
  readonly trigger: ReactElement;
  /** Only these actions (the "own" actions of the per-action view). */
  readonly only?: readonly string[];
}): ReactElement {
  const { t } = useTranslation();
  const label = useActionLabel();
  const id = useId();
  const actions = type.actions.filter(
    (action) => !only || only.includes(action.name),
  );
  return (
    <Popover>
      <PopoverTrigger render={trigger} />
      <PopoverContent className='w-72'>
        <PopoverHeader>
          <PopoverTitle>
            {t('permissionAdmin.matrix.editActions', {
              module: t(type.title, { defaultValue: type.title }),
            })}
          </PopoverTitle>
          {disabled ? (
            <PopoverDescription>
              {t('permissionAdmin.role.readOnly')}
            </PopoverDescription>
          ) : null}
        </PopoverHeader>
        <ul className='flex flex-col gap-2'>
          {actions.map((action) => {
            const locked = lockedReason(access, action.name);
            const checked = access.actions.includes(action.name);
            const fieldId = `${id}-${action.name}`;
            return (
              <li key={action.name} className='flex items-start gap-2'>
                <Checkbox
                  id={fieldId}
                  checked={checked}
                  disabled={disabled || (!checked && Boolean(locked))}
                  onCheckedChange={(next) =>
                    onChange(
                      toggleAction(type, access, action.name, next === true),
                    )
                  }
                />
                <div className='flex min-w-0 flex-col'>
                  <Label htmlFor={fieldId} className='font-normal'>
                    {label(type, action.name)}
                    {action.highRisk ? (
                      <StatusBadge tone='warning' size='sm'>
                        <TriangleAlert aria-hidden />
                        {t('permissionAdmin.matrix.highRisk')}
                      </StatusBadge>
                    ) : null}
                  </Label>
                  {locked && !checked ? (
                    <span className='text-xs text-muted-foreground'>
                      {t(locked)}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Blank while no action needs a scope (permissions.md: Tạo alone has none). */
export function ScopeCell({
  type,
  access,
  disabled,
  onChange,
}: CellProps): ReactElement | null {
  const { t } = useTranslation();
  if (!access.scope) return null;
  const items = type.scopes.map((scope) => ({
    value: scope,
    label: t(SCOPE_LABEL[scope]),
  }));
  return (
    <Select
      items={items}
      value={access.scope}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) onChange(withScope(type, access, next));
      }}
    >
      <SelectTrigger
        size='sm'
        className='w-36'
        aria-label={t('permissionAdmin.matrix.scope')}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const GROUP_ICON = { hidden: EyeOff, view: Eye, edit: Pencil } as const;

/** One chip per information group, cycling Ẩn → Xem → Xem và sửa; the icon and the word tell the level apart. */
export function GroupsCell({
  type,
  access,
  disabled,
  onChange,
  cycle,
}: CellProps & {
  readonly cycle: (access: TypeAccess, group: string) => TypeAccess;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!type.groups.length) return null;
  // Without Xem the chips stay, dimmed, and say why they cannot change (access-redesign.md, "Tab Quyền").
  const needsView = !access.actions.includes('view');
  const needsViewText = t('permissionAdmin.matrix.groupNeedsView');
  return (
    <div className='flex flex-wrap gap-1'>
      {type.groups.map((group) => {
        const stored = access.groups[group.key] as
          keyof typeof GROUP_ICON | undefined;
        const level: keyof typeof GROUP_ICON = stored ?? 'hidden';
        const Icon = GROUP_ICON[level];
        const groupTitle = t(group.title, { defaultValue: group.title });
        const levelTitle = t(`docs.groupLevels.${level}`);
        if (needsView)
          // A disabled button gets no hover title, so the dimmed chip is a span that carries "Cần quyền Xem".
          return (
            <span
              key={group.key}
              title={needsViewText}
              aria-label={`${groupTitle}: ${needsViewText}`}
              className='inline-flex h-6 items-center gap-1 rounded-[min(var(--radius-md),10px)] border border-dashed px-2 text-xs text-muted-foreground opacity-60'
            >
              <EyeOff aria-hidden className='size-3' />
              {groupTitle}
            </span>
          );
        return (
          <Button
            key={group.key}
            type='button'
            size='xs'
            variant={level === 'hidden' ? 'outline' : 'secondary'}
            disabled={disabled}
            aria-label={t('permissionAdmin.matrix.groupHint', {
              group: groupTitle,
              level: levelTitle,
            })}
            onClick={() => onChange(cycle(access, group.key))}
          >
            <Icon aria-hidden />
            <span className={level === 'hidden' ? 'text-muted-foreground' : ''}>
              {groupTitle}: {levelTitle}
            </span>
            {group.highRisk ? <TriangleAlert aria-hidden /> : null}
          </Button>
        );
      })}
      {needsView ? (
        // A finger cannot hover: the reason is written out on touch screens.
        <span className='hidden text-xs text-muted-foreground pointer-coarse:inline'>
          {needsViewText}
        </span>
      ) : null}
    </div>
  );
}

/** "Đã sửa": a pencil and a word, not a tint alone (A2). */
export function ChangedBadge(): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone='warning' size='sm'>
      <Pencil aria-hidden />
      {t('permissionAdmin.matrix.changed')}
    </StatusBadge>
  );
}
