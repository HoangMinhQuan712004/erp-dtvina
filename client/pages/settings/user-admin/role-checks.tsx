/**
 * The roles to tick in a person's Vai trò cell, each with a line saying what it lets them do (mockup
 * `mo-nguoi-dung`). Read when the list opens.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { CheckList } from '#components/cell-edit/index';
import { IconTile } from '#components/icon-tile';

import { useRoleLooks } from '../permissions/role-page/use-role-looks.js';

const MODULES = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
] as const;

export function RoleChecks({
  options,
  values,
  onToggle,
}: {
  readonly options: readonly {
    readonly value: string;
    readonly title: string;
  }[];
  readonly values: ReadonlySet<string>;
  readonly onToggle: (value: string, on: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { found, look } = useRoleLooks(options.map((option) => option.value));

  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.userCells.about.${key}`, values));
  const about = (key: string): string | undefined => {
    const levels = found.get(key)?.levels;
    if (!levels) return undefined;
    const at = (wanted: readonly string[]) =>
      MODULES.filter((module) => {
        const held = levels.subsystems[module];
        return (
          held &&
          wanted.includes(held.level === 'custom' ? held.base : held.level)
        );
      }).map((module) => word(`module.${module}`));
    const does = at(['work', 'manage']);
    const sees = at(['view']);
    const { sell, buy } = levels.prices;
    const price = word(
      sell && buy
        ? 'priceAll'
        : sell
          ? 'priceSell'
          : buy
            ? 'priceBuy'
            : 'priceNone',
    );
    if (does.length === MODULES.length) return word('everywhere');
    if (does.length)
      return `${word('work', { names: does.join(', ') })}, ${price}`;
    if (sees.length)
      return `${word('view', { names: sees.join(', ') })}, ${price}`;
    return undefined;
  };

  return (
    <CheckList
      groups={[
        options.map((option) => ({
          value: option.value,
          title: option.title,
          hint: about(option.value),
          icon: (
            <IconTile
              icon={look(option.value)[0]}
              tone={look(option.value)[1]}
              size={32}
            />
          ),
        })),
      ]}
      values={values}
      onToggle={onToggle}
    />
  );
}
