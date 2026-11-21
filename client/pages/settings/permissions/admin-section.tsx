import type { LocalizedText } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import { useId, type ReactElement } from 'react';

import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';

import { ChangedBadge } from './matrix-cells.js';
import { adminActions, toggleAdmin, type RoleMatrix } from './model.js';
import { type AdminItem } from './data.js';

export function AdminSection({
  items,
  matrix,
  saved,
  disabled,
  onChange,
}: {
  readonly items: readonly AdminItem[];
  readonly matrix: RoleMatrix;
  readonly saved: RoleMatrix;
  readonly disabled: boolean;
  readonly onChange: (next: RoleMatrix) => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const text = (value: LocalizedText | undefined): string =>
    value === undefined
      ? ''
      : typeof value === 'string'
        ? t(value, { defaultValue: value })
        : t(value.key, {
            ns: value.ns,
            defaultValue: value.defaultValue ?? value.key,
          });
  if (!items.length)
    return (
      <p className='text-sm text-muted-foreground'>
        {t('permissionAdmin.matrix.noAdmin')}
      </p>
    );
  const sections = new Map<string, AdminItem[]>();
  for (const item of items) {
    const key = text(item.section);
    sections.set(key, [...(sections.get(key) ?? []), item]);
  }
  return (
    <div className='flex flex-col gap-6'>
      {[...sections.entries()].map(([section, list]) => (
        <section key={section} className='flex flex-col gap-2'>
          <h2 className='text-sm font-semibold'>{section}</h2>
          <ul className='divide-y rounded-lg border'>
            {list.map((item) => {
              const held = adminActions(
                matrix,
                item.resource.type,
                item.resource.id,
              );
              const before = adminActions(
                saved,
                item.resource.type,
                item.resource.id,
              );
              const changed =
                [...held].sort().join() !== [...before].sort().join();
              const rowId = `${id}-${item.resource.type}-${item.resource.id}`;
              return (
                <li
                  key={`${item.resource.type}:${item.resource.id}`}
                  className='flex flex-col gap-2 p-3 md:flex-row md:items-start md:gap-4'
                >
                  <div className='flex min-w-0 flex-col gap-1 md:w-72 md:shrink-0'>
                    <span className='font-medium'>{text(item.title)}</span>
                    {item.description ? (
                      <span className='text-xs text-muted-foreground'>
                        {text(item.description)}
                      </span>
                    ) : null}
                    {changed ? <ChangedBadge /> : null}
                  </div>
                  <div
                    role='group'
                    aria-label={`${t('permissionAdmin.matrix.adminActions')} ${text(item.title)}`}
                    // Under a finger each action is a 44px row, in as many columns of at least 12rem as fit, one per row when
                    // narrower (audit 2026-11-21: 16px boxes were easy to mis-tap; the group must fill the row, or the grid
                    // shrank to its content and broke "Quản lý luồng duyệt" one word per line).
                    className='flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-2 pointer-coarse:grid pointer-coarse:grid-cols-[repeat(auto-fill,minmax(min(100%,12rem),1fr))] pointer-coarse:gap-y-0'
                  >
                    {item.actions.map((action) => {
                      const fieldId = `${rowId}-${action.name}`;
                      return (
                        <div
                          key={action.name}
                          className='flex items-center gap-2 pointer-coarse:min-h-11'
                        >
                          <Checkbox
                            id={fieldId}
                            checked={held.includes(action.name)}
                            disabled={disabled}
                            onCheckedChange={(next) =>
                              onChange(
                                toggleAdmin(
                                  matrix,
                                  item.resource,
                                  action.name,
                                  next === true,
                                ),
                              )
                            }
                          />
                          <Label
                            htmlFor={fieldId}
                            // The 44px tap area is a pseudo-element: the label keeps one line's height, so it neither reads
                            // nor measures as text broken over three lines.
                            className='relative font-normal pointer-coarse:flex-1 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-4'
                          >
                            {text(action.title)}
                            {action.highRisk ? (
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
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
