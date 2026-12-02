// Markers that styles.css reads in place of `:has()` rules (perf-client4a, docs/design/perf-client.md section 12).
//
// A `:has()` rule on `body`, a label, an input group or a table cell is tried again each time anything under it
// changes; with all 15 of the application's rules in place a drawer, a filter and a page-size change took twice as long
// (only removing every one helped), so each condition is set from code at the moment it starts or stops holding:
//
//  - `body[data-save-bar]`: a SaveBar is on screen (`useSaveBarMarker`), so the toasts stand above it.
//  - `body[data-bottom-overlay]`: a dialog, an alert dialog or a bottom sheet is open, so the toasts stand above its
//    footer. Overlays are portalled as children of `body`, so `body`'s own children are watched, and each portal
//    container inside (never the application's tree).
//  - `label[data-focus-visible]`: the label's `.sr-only` control has keyboard focus (a card-style radio or checkbox).
//  - `[data-slot='input-group'][data-control-focus]`: the group's control has keyboard focus and no control in the
//    group is marked invalid.
//
// The shadcn primitives under client/components/ui/ are not edited, which is why the first three are set here, from
// outside them. Installed once, as the client starts (client/index.tsx).
import { useEffect } from 'react';

const OVERLAYS =
  "[data-slot='dialog-content'], [data-slot='alert-dialog-content'], [data-slot='sheet-content'][data-side='bottom']";

let saveBars = 0;

function setBodyFlag(name: string, on: boolean): void {
  if (typeof document === 'undefined') return;
  if (document.body.hasAttribute(name) !== on) document.body.toggleAttribute(name, on);
}

/** Holds `body[data-save-bar]` while the calling component is mounted (several bars may overlap). */
export function useSaveBarMarker(): void {
  useEffect(() => {
    saveBars += 1;
    setBodyFlag('data-save-bar', true);
    return () => {
      saveBars -= 1;
      if (saveBars <= 0) {
        saveBars = 0;
        setBodyFlag('data-save-bar', false);
      }
    };
  }, []);
}

// Portals are children of `body` and what they hold may arrive a commit after the container does, so each container
// is watched inside too; only what is under a portal is scanned, never the application's own tree.
const portals = new Map<Element, { observer: MutationObserver; open: boolean }>();

function syncOverlays(): void {
  let open = false;
  for (const entry of portals.values()) if (entry.open) open = true;
  setBodyFlag('data-bottom-overlay', open);
}

function watchPortal(container: Element): void {
  if (portals.has(container) || container.id === 'root') return;
  const entry = {
    open: container.querySelector(OVERLAYS) !== null,
    observer: new MutationObserver(() => {
      const open = container.querySelector(OVERLAYS) !== null;
      if (open !== entry.open) {
        entry.open = open;
        syncOverlays();
      }
    }),
  };
  entry.observer.observe(container, { childList: true, subtree: true });
  portals.set(container, entry);
}

function watchBody(records: MutationRecord[]): void {
  for (const record of records) {
    for (const node of record.addedNodes) if (node instanceof Element) watchPortal(node);
    for (const node of record.removedNodes) {
      const entry = node instanceof Element ? portals.get(node) : undefined;
      if (entry) {
        entry.observer.disconnect();
        portals.delete(node as Element);
      }
    }
  }
  syncOverlays();
}

let labelMarked: Element | null = null;
let groupMarked: Element | null = null;

function mark(
  current: Element | null,
  next: Element | null,
  name: string,
): Element | null {
  if (current === next) return current;
  current?.removeAttribute(name);
  next?.setAttribute(name, '');
  return next;
}

function syncFocus(): void {
  const active = document.activeElement;
  let label: Element | null = null;
  let group: Element | null = null;
  if (active instanceof HTMLElement && active.matches(':focus-visible')) {
    if (active.classList.contains('sr-only') && active.parentElement?.tagName === 'LABEL') {
      label = active.parentElement;
    }
    if (active.matches("[data-slot='input-group-control']")) {
      const found = active.closest("[data-slot='input-group']");
      if (found && !found.querySelector("[aria-invalid='true']")) group = found;
    }
  }
  labelMarked = mark(labelMarked, label, 'data-focus-visible');
  groupMarked = mark(groupMarked, group, 'data-control-focus');
}

let installed = false;

export function installDomMarkers(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  for (const child of document.body.children) watchPortal(child);
  syncOverlays();
  new MutationObserver(watchBody).observe(document.body, { childList: true });
  // `:focus-visible` can turn on without a new focus event (a key pressed after a click), and a control turns invalid
  // while it keeps focus (a submit by Enter), so the keyboard and input events re-read the active element too.
  for (const type of ['focusin', 'focusout', 'keydown', 'keyup', 'pointerdown', 'input', 'change']) {
    document.addEventListener(type, () => queueMicrotask(syncFocus), true);
  }
  syncFocus();
}
