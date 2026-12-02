// Dev only, behind APP_DEV_FAST_JSX=1 (vite.config.ts, perf-client4b): the `react/jsx-dev-runtime` import of the dev
// transform, answered by React's production element factory instead of the development one, which captures a stack
// and creates a console task for every element. `__react-jsx-prod` is the alias vite.config.ts points at
// `react/cjs/react-jsx-runtime.production.js`.
import { Fragment, jsx, jsxs } from '__react-jsx-prod';

export { Fragment, jsx, jsxs };

export function jsxDEV(type, props, key, isStatic) {
  return isStatic ? jsxs(type, props, key) : jsx(type, props, key);
}
