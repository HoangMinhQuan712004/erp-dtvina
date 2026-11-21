import {
  Braces,
  Calendar,
  Fingerprint,
  Hash,
  Link2,
  ToggleRight,
  Type,
} from 'lucide-react';

import type { Tone } from '#components/tone';

/** The kind of value a field or column holds, for the tile before it (visual redo A2). */
export type TypeGroup =
  'relation' | 'number' | 'time' | 'boolean' | 'json' | 'id' | 'text';

/** One icon and tone per kind, shared by the Fields and Physical structure tabs so a type reads the same in both. */
export const TYPE_GROUPS: Record<
  TypeGroup,
  { readonly icon: typeof Type; readonly tone: Tone }
> = {
  relation: { icon: Link2, tone: 'magenta' },
  number: { icon: Hash, tone: 'amber' },
  time: { icon: Calendar, tone: 'teal' },
  boolean: { icon: ToggleRight, tone: 'lime' },
  json: { icon: Braces, tone: 'violet' },
  id: { icon: Fingerprint, tone: 'slate' },
  text: { icon: Type, tone: 'blue' },
};

/** The kind of a physical column, from the portable data type the inspector reports. */
export function physicalTypeGroup(dataType: string): TypeGroup {
  switch (dataType) {
    case 'integer':
    case 'bigInt':
    case 'decimal':
    case 'float':
    case 'double':
      return 'number';
    case 'date':
    case 'time':
    case 'datetime':
    case 'datetimeTz':
      return 'time';
    case 'boolean':
      return 'boolean';
    case 'json':
      return 'json';
    case 'uuid':
      return 'id';
    default:
      return 'text';
  }
}
