import type { ReactElement } from 'react';

import { RoleField } from '../settings/accounting/form.js';
import { useRoleNames, useTitle } from '../settings/permissions/data.js';

/** A saved role as its title (the key while the roles load or cannot be listed). */
export function RoleText({ value }: { readonly value: string }): ReactElement {
  const roles = useRoleNames();
  const title = useTitle();
  const found = roles.data?.data?.find((role) => role.key === value);
  return (
    <span className='min-w-0 break-words'>
      {found ? title(found.title, found.key) : value}
    </span>
  );
}

/** The role picker of the accounting settings, for a cell of a line table. */
export function RoleControl({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (next: string) => void;
}): ReactElement {
  return (
    <RoleField
      id={id}
      label={label}
      value={value}
      disabled={disabled}
      onChange={onChange}
    />
  );
}
