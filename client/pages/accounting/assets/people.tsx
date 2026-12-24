import { useTranslation } from '@nocobase/i18n/client';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState, type ReactElement } from 'react';

import { OrgUnitPicker } from '#components/org-unit-picker';

import { UserPicker } from '../../settings/organization/user-picker.js';

/**
 * A person of the application (a cell with `ref: user`: an asset's custodian, the giver and the receiver of a movement). Read, the
 * name only (never the id); editing, the shared search box over people, which keeps the name of whoever was just chosen.
 */
export function PersonCell({
  id,
  label,
  value,
  names,
  source,
  onChange,
  disabled,
  invalid,
  placeholder,
}: {
  /** The people of the field: `documents/<type>/options/<field>`, which also names a person by id. */
  readonly source: string;
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** The names of the people the record already names, by id. */
  readonly names?: Readonly<Record<string, string>>;
  /** Left out, the cell is read. */
  readonly onChange?: (value: string) => void;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly placeholder?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  const name = value ? (picked[value] ?? names?.[value] ?? '') : '';
  // A person the page does not name yet (a custodian taken from another card): the field's own options name them by id.
  useEffect(() => {
    if (!value || name) return undefined;
    let live = true;
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: source,
        query: { ids: value },
      })
      .then(({ data }) => {
        const found = data.find((item) => item.id === value);
        if (live && found)
          setPicked((held) => ({ ...held, [found.id]: found.name }));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, name, source, value]);
  if (!onChange)
    return value && name ? (
      <p
        id={id}
        className='flex min-h-8 items-center text-sm leading-5 break-words'
      >
        {name}
      </p>
    ) : null;
  return (
    <UserPicker
      id={id}
      label={label}
      source={source}
      value={
        value
          ? [{ id: value, name: name || t('accounting.assetUi.person') }]
          : []
      }
      placeholder={placeholder ?? t('accounting.assetUi.pickPerson')}
      clearLabel={t('accounting.assetUi.clearPerson')}
      disabled={disabled}
      invalid={invalid}
      onChange={(people) => {
        const next = people[0];
        if (next) setPicked((held) => ({ ...held, [next.id]: next.name }));
        onChange(next?.id ?? '');
      }}
    />
  );
}

/** The department of a card: an organisation unit, read as its title. */
export function UnitCell({
  id,
  label,
  value,
  names,
  onChange,
  disabled,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly names?: Readonly<Record<string, string>>;
  readonly onChange?: (value: string) => void;
  readonly disabled?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  const name = value ? (picked[value] ?? names?.[value] ?? '') : '';
  if (!onChange)
    return value && name ? (
      <p
        id={id}
        className='flex min-h-8 items-center text-sm leading-5 break-words'
      >
        {name}
      </p>
    ) : null;
  return (
    <OrgUnitPicker
      id={id}
      label={label}
      value={value || null}
      valueLabel={name || undefined}
      clearable
      placeholder={t('stockShort.asset.noDepartment')}
      disabled={disabled}
      onChange={(next, option) => {
        if (next && option)
          setPicked((held) => ({ ...held, [next]: option.title }));
        onChange(next ?? '');
      }}
    />
  );
}
