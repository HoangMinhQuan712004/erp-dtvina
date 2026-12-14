import { lazy } from 'react';

// The fields load when the screen opens (perf-load, 2026-12-14): a static import in `screens.tsx` put the date picker, the
// calendar and date-fns into the first download of every page, through the route file. `React.lazy` shows the page's loading
// state for the first draw of the form only. A module of its own keeps `screens.tsx` free of a component declaration.
export const RepostFields = lazy(() =>
  import('./fields.js').then((module) => ({ default: module.RepostFields })),
);
