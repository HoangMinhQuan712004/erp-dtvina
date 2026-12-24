/**
 * The two places of a record view on a phone that its parts are drawn into (mock xem-dien-thoai): the progress strip
 * stands above the tabs, the total line in the bar at the foot of the screen. `RecordPage shortView` provides them; at
 * a desk, and outside a view, both are absent and the parts stay where they are written.
 */
import { createContext } from 'react';

export interface ViewSlots {
  readonly steps: HTMLElement | null;
  readonly total: HTMLElement | null;
  /** The foot's row of buttons, for a part that draws the screen's own main step there (`ownsFoot`). */
  readonly buttons?: HTMLElement | null;
  /** A draft, a paper waiting for approval, a returned or cancelled one: no progress strip. */
  readonly quiet?: boolean;
}

export const ViewSlotsContext = createContext<ViewSlots | null>(null);
