/**
 * Touch sizes of the module's small controls (owner rule: 44px targets on tablets and phones). A switch is 18px tall
 * and its own hit area reaches 34px; on a coarse pointer it reaches 46px. A record link in a table row keeps its line
 * height and takes 12px more above and below for the finger only.
 */
export const TOUCH_SWITCH = 'pointer-coarse:after:-inset-y-3.5';
export const TOUCH_LINK =
  'pointer-coarse:inline-block pointer-coarse:-my-3 pointer-coarse:py-3';
