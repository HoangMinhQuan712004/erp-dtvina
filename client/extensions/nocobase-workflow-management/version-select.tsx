import { ChoiceCombobox } from '#components/choice-combobox';
import type { ReactElement } from 'react';

export interface WorkflowVersionOption {
  readonly version: number;
  readonly label: string;
}

export interface WorkflowVersionSelectProps {
  readonly versions: readonly WorkflowVersionOption[];
  readonly value: number | undefined;
  readonly onChange: (version: number | undefined) => void;
  readonly label: string;
  readonly allLabel?: string;
  readonly appearance?: 'field' | 'tag';
}

/** A controlled version viewer; the host owns fetching and URL state. */
export function WorkflowVersionSelect({
  versions,
  value,
  onChange,
  label,
  allLabel,
  appearance = 'tag',
}: WorkflowVersionSelectProps): ReactElement {
  const ordered = [...versions].sort((a, b) => b.version - a.version);
  const latest = ordered[0]?.version;
  const items = [
    ...(allLabel ? [{ value: 'all', label: allLabel }] : []),
    ...ordered.map(({ version, label }) => ({ value: String(version), label })),
  ];
  const selected =
    value === undefined ? (allLabel ? 'all' : String(latest)) : String(value);
  const changeVersion = (next: string) =>
    onChange(!next || next === 'all' ? undefined : Number(next));
  const tag = appearance === 'tag';
  return (
    <ChoiceCombobox
      label={label}
      value={selected}
      options={items}
      onChange={changeVersion}
      size='sm'
      className={
        tag
          ? 'inline-flex h-6 min-h-6 w-auto max-w-48 rounded-md border-transparent bg-muted px-2 text-xs font-normal tracking-normal text-foreground'
          : 'w-44 font-normal tracking-normal'
      }
    />
  );
}
