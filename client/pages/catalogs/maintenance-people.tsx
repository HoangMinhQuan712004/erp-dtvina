import { PersonCell } from '../accounting/assets/people.js';
import type { CustomCell } from './lines-editor.js';

/**
 * A person of a line (`ref: user`: a team member, the person a task is given to). The line table has no cell of its own for a
 * person, so it is drawn here: the shared search over people when edited, the name (never the id) when read. `source` is the
 * options of a head field that holds a person (`documents/<type>/options/<field>`): the options endpoint serves head fields only, as the
 * asset movement's giver and receiver do (`movement-fields.tsx`); it also names a person by id.
 */
export function personCell(source: string): CustomCell {
  return {
    control: (context) => (
      <PersonCell
        id={context.id}
        label={context.label}
        value={context.value}
        source={source}
        disabled={context.disabled}
        invalid={context.invalid}
        onChange={context.onChange}
      />
    ),
    text: (value) => (
      <PersonCell
        id='maintenance-person'
        label=''
        value={value}
        source={source}
      />
    ),
  };
}
