// Dev only, behind APP_DEV_FAST_JSX=1 (vite.config.ts, perf-client4b): the `react/jsx-dev-runtime` and `react/jsx-runtime` imports,
// answered by React's production element factory instead of the development one, which captures a stack and creates a console
// task for every element. `__react-jsx-prod` is the alias vite.config.ts points at `react/cjs/react-jsx-runtime.production.js`.
//
// Application change (2026-12-03, full test run): the development factory also marks the elements of a static children list
// (`<a>{x}{y}</a>`, the `jsxs` call) as already checked for keys. react-dom (still the development build) warns "Each child in a
// list should have a unique key" about any child that carries the development `_store` and was not marked, and the elements made by
// `React.createElement` / `cloneElement` (Base UI, shadcn) carry it. Without the mark the toast viewport, tooltip, dialog and checkbox
// of every page raised that warning although nothing is a list; the Playwright tests that collect console errors failed on it.
// Elements made by this production factory have no `_store`, so react-dom never checks them: the key warnings of the application's
// own lists are not raised in dev while the fast runtime is on (set APP_DEV_FAST_JSX=0 to get them back).
import {
  Fragment,
  jsx as jsxProd,
  jsxs as jsxsProd,
} from '__react-jsx-prod';

export { Fragment };

function markChecked(children) {
  if (!Array.isArray(children)) return;
  for (const child of children) {
    if (child !== null && typeof child === 'object' && child._store)
      child._store.validated = 1;
  }
}

export function jsx(type, props, key) {
  return jsxProd(type, props, key);
}

export function jsxs(type, props, key) {
  markChecked(props.children);
  return jsxsProd(type, props, key);
}

export function jsxDEV(type, props, key, isStatic) {
  return isStatic ? jsxs(type, props, key) : jsx(type, props, key);
}
