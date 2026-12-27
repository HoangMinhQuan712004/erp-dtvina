import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useTranslation } from '@nocobase/i18n/client';
import { XIcon } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { useLocation, useNavigate, type To } from 'react-router';

import { DiscardScope } from '#components/discard-guard';
import { DrawerHeadContext } from '#components/drawer-head';
import {
  DrawerExpandButton,
  DrawerResizeHandle,
  useDrawerSize,
} from '#components/drawer-resize';
import { drawerWidthOf, rememberDrawerWidth } from '#components/drawer-widths';
import {
  IDENTITY_PANEL,
  OVERLAY_SIZE,
  OverlayBody,
  OverlayCloseContext,
  OverlayFooter,
  OverlayHeader,
  type OverlayFooterProps,
  type OverlaySize,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '#components/ui/dialog';
import {
  RouteOverlayContext,
  RouteOverlayHostContext,
  type RouteOverlayHostConfig,
  type RouteOverlayHostValue,
} from '@nocobase/app-client/route-containers';
import { cn } from 'cn';
import { useGoOrigin, useReturnOrigin } from '#lib/return-origin';
import { useShownAgain } from '../routing/kept-drawers.js';

// The template's own forms that ask their own question render it inside the overlay; see `discard-guard.tsx`.
export { OwnDiscardQuestion } from '#components/discard-guard';

/**
 * Application change (chủ dự án, 24/12): on a laptop the content of a drawer, its head, body and foot, is drawn at 87.5%
 * (styles.css, `drawer-zoom`). The panel itself and its resize handle stay outside, so its size does not change; elsewhere
 * the box is `display: contents` and draws nothing.
 */
function DrawerFrame({
  drawer,
  children,
}: {
  readonly drawer: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return drawer ? <div data-slot='drawer-zoom'>{children}</div> : children;
}

export interface RouteOverlayProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  /** Where closing navigates. Defaults to the parent route, keeping the current search string. */
  readonly closeTo?: To;
  /** Runs before every close; resolving `false` keeps the overlay open, for example to guard unsaved changes. */
  readonly beforeClose?: () => boolean | Promise<boolean>;
  /**
   * Unsaved changes the overlay cannot see by itself (guideline T3.9, mobile.md M7.4). Every route overlay asks
   * "Discard changes?" before every way out — ×, Esc, the backdrop, Cancel through `close()`, browser back and
   * forward, the phone's back gesture and links — while a `FeedbackForm` inside has unsaved input, and reloading or
   * closing the tab then gets the browser's warning. A `FeedbackForm` given `values={form.getValues}` and
   * `savedValues` is unsaved whenever its values differ from the saved ones, whatever changed them (a Select, a date,
   * a relation, an upload, a restored draft); one without them is unsaved once the user typed or changed a native
   * field in it. `dirty` adds what neither shows (a function is read when leaving): `false` or `undefined` never
   * switches off unsaved input the overlay found, and a saved draft does not count as saved. Passing it also counts
   * typing in any other `<form>` inside the overlay. Leaving does not ask during the save itself (while the
   * `FeedbackForm` is still running its `onSubmit`: navigate or `close()` from it), and still asks while the save
   * button is disabled, because the input is still there to lose. After a save that failed or was rejected, browser back
   * and a reload still ask.
   */
  readonly dirty?: boolean | (() => boolean);
  readonly className?: string;
  /**
   * Application change (docs/design/drawer.md, "Co giãn"): the fixed key a drawer's width is kept under, per person.
   * A drawer the application opened for a route defaults to the route's name; pass one to share a width between
   * routes that show the same drawer, such as a user's profile under Users and under Permissions.
   */
  readonly resizeKey?: string;
  /**
   * Every drawer expands up to the sidebar from the icon button in its top left corner, and back (owner, 2026-11-22
   * and 2026-11-24; drawer.md "Co giãn"). `false` leaves the button out. Never on a phone.
   */
  readonly expandable?: boolean;
  /**
   * The body brings its own header and padding, as a record's page does (`DocumentRecordDrawer`): the title is read
   * out but not shown, and the drawer draws no head of its own. The record head shows the expand and close buttons in
   * its first row through `useDrawerHeadControls` (owner, 2026-11-24: the slim bar that held them wasted 60px on a
   * phone); until one does, they sit in the drawer's top corners.
   */
  readonly bare?: boolean;
  /**
   * The identity dialog (docs/design/dialogs.md, direction A, owner choice 2026-11-24): an `OverlayHeader` with the
   * record's lead, task line, name and chips. Giving `header`, `size` or `status` to a `RouteDialog` draws the dialog
   * in the identity frame: a fixed header and footer, the body the only part that scrolls, one soft shadow, a bottom
   * sheet with a grab bar on a phone. `title` still names the route while it loads and is the accessible name when
   * there is no `header`. A drawer ignores all three. Application change; see `.agents/rules/components.md`,
   * "Overlays: the identity dialog".
   */
  readonly header?: ReactNode;
  /** `sm` 480px, `md` 600px (the default), `lg` 720px, `xl` 880px. */
  readonly size?: OverlaySize;
  /**
   * The footer of an identity dialog as data: what changed (with Hoàn tác), the error count, the sentence that says
   * what happens, and the primary button that names the task. Ignored when `footer` is given. See `OverlayFooter`.
   */
  readonly status?: OverlayFooterProps;
}

/** What a page's `RouteDrawer` hands to the panel the application opened, beyond the host's own configuration. */
type DrawerHostConfig = RouteOverlayHostConfig &
  Pick<
    RouteOverlayProps,
    'resizeKey' | 'expandable' | 'bare' | 'header' | 'size' | 'status'
  >;

// Lets an overlay rendered through another overlay's outlet return focus into
// the enclosing panel. Two overlays reached by one URL mount in the same
// commit, so the nested one never observes the parent panel taking focus and
// would otherwise fall back to `document.body`.
const ParentPopupContext =
  createContext<RefObject<HTMLDivElement | null> | null>(null);

/**
 * The shared implementation of `RouteDialog` and `RouteDrawer`: a modal that is open for as long as its route matches,
 * and closes by navigating away from it. Route registration stays with the application.
 *
 * On a route that declares a `dialog` or `drawer` presentation the application has already opened the panel, and this
 * component configures that one instead of opening a second: its title, description, footer, `closeTo` and
 * `beforeClose` move to the host and its children render in the host's body. On any other route it opens its own.
 * The host context comes from `@nocobase/app-client`, so a plugin's own copy of this component joins the same panel.
 */
export function RouteOverlay({
  dirty,
  children,
  ...props
}: RouteOverlayProps & { readonly drawer?: boolean }): ReactElement {
  const host = useContext(RouteOverlayHostContext);
  // Always on inside an application, whether or not the page passes `dirty`: a page cannot leave out the question by
  // leaving out the prop.
  const content = (
    <OverlayDiscardScope dirty={dirty}>{children}</OverlayDiscardScope>
  );
  return host ? (
    <HostedRouteOverlay host={host} {...props}>
      {content}
    </HostedRouteOverlay>
  ) : (
    <RouteOverlayFrame {...props}>{content}</RouteOverlayFrame>
  );
}

/** The overlay's discard question, over the forms in the panel it renders inside. */
function OverlayDiscardScope({
  dirty,
  children,
}: {
  readonly dirty?: boolean | (() => boolean);
  readonly children?: ReactNode;
}): ReactNode {
  const popupRef = useContext(ParentPopupContext);
  return (
    <DiscardScope containerRef={popupRef} dirty={dirty}>
      {children}
    </DiscardScope>
  );
}

function HostedRouteOverlay({
  host,
  children,
  drawer: _drawer,
  ...config
}: RouteOverlayProps & {
  readonly host: RouteOverlayHostValue;
  readonly drawer?: boolean;
}): ReactElement {
  // Runs after every render so the footer and guard the host shows are always this render's. There is no cleanup:
  // the host stops using the configuration once it is told the page is gone, and an `<Activity>` that only hides
  // the page during a recheck must not take its close guard away.
  useLayoutEffect(() => {
    host.configure(config);
  });
  return (
    <RouteOverlayHostContext.Provider value={null}>
      {children}
    </RouteOverlayHostContext.Provider>
  );
}

export interface RouteOverlayHostProps {
  readonly drawer?: boolean;
  /** Shown until the hosted page configures its own title, and whenever its content is concealed. */
  readonly title: ReactNode;
  /**
   * True while the page component is mounted. While it is false — the module is loading, failed or was denied — the
   * host ignores what an earlier mount configured and closes without a guard.
   */
  readonly ready?: boolean;
  /**
   * True while the mounted page is hidden, for example during an authorization recheck: the host shows only its own
   * title and no footer, so nothing the page derived from protected data stays on screen. The page's close guard
   * is temporarily blocked until the page's effects reconnect, because hiding disconnects form dirty registrations.
   */
  readonly concealed?: boolean;
  /** The drawer's width key until the page names its own: the route's name (drawer.md, "Co giãn" item 6). */
  readonly resizeKey?: string;
  /**
   * The size of a route dialog that uses the identity frame (`identityDialogSizeOf(route.name)`), so it opens in that
   * frame at once instead of changing frame when its page module configures it. The page's own `size` wins.
   */
  readonly identitySize?: OverlaySize;
  readonly children?: ReactNode;
}

/** The × a bare drawer's record head shows in its first row (`#components/drawer-head`). */
function InlineCloseButton(): ReactElement {
  const { t } = useTranslation();
  return (
    <DialogClose
      render={<Button variant='ghost' size='icon-sm' className='shrink-0' />}
    >
      <XIcon />
      <span className='sr-only'>
        {t('routeOverlay.close', { defaultValue: 'Close' })}
      </span>
    </DialogClose>
  );
}

/**
 * The panel the application opens for a route that declares a `dialog` or `drawer` presentation, before the page
 * module, its authorization check or its data are ready. Waiting, denial and failure render as its children; once the
 * page renders its own `RouteDialog` or `RouteDrawer` inside, that configures this panel. There is still one panel
 * and one focus trap, and the same close path and focus return as a standalone overlay. A hosted page renders its
 * `RouteDialog` or `RouteDrawer` unconditionally, as its root.
 */
function sameConfig(
  held: DrawerHostConfig | null,
  next: DrawerHostConfig | null,
): boolean {
  if (!held || !next) return held === next;
  const names = Object.keys(next) as (keyof DrawerHostConfig)[];
  return (
    names.length === Object.keys(held).length &&
    names.every((name) => sameValue(held[name], next[name]))
  );
}

/** Text, functions and objects by identity; a `closeTo` object by what it says. */
function sameValue(held: unknown, next: unknown): boolean {
  if (Object.is(held, next)) return true;
  if (
    typeof held !== 'object' ||
    typeof next !== 'object' ||
    !held ||
    !next ||
    '$$typeof' in held ||
    Object.getPrototypeOf(held) !== Object.prototype
  )
    return false;
  const a = held as Record<string, unknown>;
  const b = next as Record<string, unknown>;
  const names = Object.keys(b);
  return (
    names.length === Object.keys(a).length &&
    names.every((name) => Object.is(a[name], b[name]))
  );
}

export function RouteOverlayHost({
  drawer = false,
  title,
  ready = false,
  concealed = false,
  resizeKey,
  identitySize,
  children,
}: RouteOverlayHostProps): ReactElement {
  const [config, setConfig] = useState<DrawerHostConfig | null>(null);
  // A page configures after every draw of its own; a configuration that says the same is not drawn again.
  const host = useMemo<RouteOverlayHostValue>(
    () => ({
      configure: (next) =>
        setConfig((held) => (sameConfig(held, next) ? held : next)),
    }),
    [],
  );
  const page = ready ? config : null;
  const shown = concealed ? null : page;
  // Application change (owner, 2026-11-22: the drawer opened in two steps): the drawer's width is known from the route
  // before its module or data load, so it slides in once at its final width; the page's own class still wins.
  const pageClassName = page?.className;
  useLayoutEffect(
    () => rememberDrawerWidth(resizeKey, pageClassName),
    [resizeKey, pageClassName],
  );
  const className =
    pageClassName ?? (drawer ? drawerWidthOf(resizeKey) : undefined);
  return (
    <RouteOverlayFrame
      drawer={drawer}
      title={shown?.title ?? title}
      description={shown?.description}
      footer={shown?.footer}
      closeTo={page?.closeTo}
      beforeClose={page?.beforeClose}
      closeBlocked={ready && concealed}
      className={className}
      resizeKey={page?.resizeKey ?? resizeKey}
      expandable={page?.expandable}
      bare={page?.bare}
      header={shown?.header}
      size={page?.size ?? (drawer ? undefined : identitySize)}
      status={shown?.status}
    >
      <RouteOverlayHostContext.Provider value={host}>
        {children}
      </RouteOverlayHostContext.Provider>
    </RouteOverlayFrame>
  );
}

function RouteOverlayFrame({
  title,
  description,
  children,
  footer,
  closeTo,
  beforeClose,
  className,
  drawer = false,
  closeBlocked = false,
  resizeKey,
  expandable,
  bare = false,
  header,
  size: overlaySize,
  status,
}: RouteOverlayProps & {
  readonly drawer?: boolean;
  readonly closeBlocked?: boolean;
}): ReactElement {
  // Application change (dialogs.md, step 2): a route dialog that gives a header, a size or a status is an identity dialog.
  const identity =
    !drawer && (header != null || overlaySize != null || status != null);
  const { t } = useTranslation();
  const parentPopup = useContext(ParentPopupContext);
  // A drawer kept under its list only appears when opened again (`#/routing/kept-drawers`).
  const again = useShownAgain();
  const popupRef = useRef<HTMLDivElement>(null);
  // Application change (docs/design/drawer.md, "Co giãn"): every drawer is resizable from its left edge.
  const size = useDrawerSize({
    enabled: drawer,
    resizeKey,
    expandable,
    className,
  });
  const { attach } = size;
  // A bare drawer's record head shows the expand and close buttons in its own first row (`#components/drawer-head`);
  // the drawer draws them itself only while no head has claimed them.
  const [headClaims, setHeadClaims] = useState(0);
  const claimHead = useCallback(() => {
    setHeadClaims((count) => count + 1);
    return () => setHeadClaims((count) => count - 1);
  }, []);
  const headControls = bare && headClaims > 0;
  const attachPopup = useCallback(
    (node: HTMLDivElement | null) => {
      popupRef.current = node;
      attach(node);
    },
    [attach],
  );
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  // A parent route's Activity can stop at its first DOM element, while this portal lives outside that element.
  // Base UI creates the portal after mount, so track the actual node before connecting its visibility lifecycle.
  useLayoutEffect(() => {
    if (!portal) return;
    portal.style.removeProperty('display');
    return () => {
      portal.style.display = 'none';
    };
  }, [portal]);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }, []);
  const navigate = useNavigate();
  const location = useLocation();
  const origin = useReturnOrigin();
  const goOrigin = useGoOrigin();
  const closeScope = useMemo(
    () => ({ location, closeBlocked }),
    [location, closeBlocked],
  );
  const [closingScope, setClosingScope] = useState<typeof closeScope | null>(
    null,
  );
  const isClosing = closingScope === closeScope;
  const pendingRef = useRef<Promise<void> | null>(null);
  const generationRef = useRef(0);

  // A location change or concealment invalidates pending closes. Activity cleanup can resolve a form's old
  // confirmation, but that result must never navigate, including after permission is restored.
  useLayoutEffect(() => {
    generationRef.current += 1;
    pendingRef.current = null;
    return () => {
      generationRef.current += 1;
      setClosingScope(null);
    };
  }, [location, closeBlocked]);

  const close = useCallback((): Promise<void> => {
    if (closeBlocked) return Promise.resolve();
    if (pendingRef.current) return pendingRef.current;
    const requestGeneration = generationRef.current;
    setClosingScope(closeScope);
    const request = Promise.resolve()
      .then(async () => {
        // A recheck can start while an earlier confirmation is open, or before this microtask runs.
        if (generationRef.current !== requestGeneration) return;
        const allowed = beforeClose ? await beforeClose() : true;
        if (allowed && generationRef.current === requestGeneration) {
          // Opened from somewhere that is not the module (the Inbox, the bell): × / Esc / backdrop return there, to the
          // same history entry (`#lib/return-origin`). A dialog opened over the drawer has no origin of its own.
          if (origin) await goOrigin(origin);
          else
            await navigate(
              closeTo ?? { pathname: '..', search: location.search, hash: '' },
              { relative: 'route', replace: true },
            );
        }
      })
      .finally(() => {
        if (generationRef.current === requestGeneration) {
          pendingRef.current = null;
          setClosingScope(null);
        }
      });
    pendingRef.current = request;
    return request;
  }, [
    beforeClose,
    closeBlocked,
    closeScope,
    closeTo,
    goOrigin,
    location,
    navigate,
    origin,
  ]);
  const value = useMemo(() => ({ close, isClosing }), [close, isClosing]);
  const overlayClose = useMemo(
    () => ({
      requestClose: () => {
        void close().catch((error: unknown) => {
          console.error('Failed to close route overlay', error);
        });
      },
    }),
    [close],
  );
  const closeButton = (
    <DialogClose
      render={
        <Button
          variant='ghost'
          size='icon-sm'
          className='absolute top-2 right-2'
        />
      }
    >
      <XIcon />
      <span className='sr-only'>
        {t('routeOverlay.close', { defaultValue: 'Close' })}
      </span>
    </DialogClose>
  );
  // One object while the buttons are the same: every record head inside reads this context, so a new object on each
  // drawer render (the host renders whenever its page configures it) drew the whole form again (performance.md).
  const canExpand = drawer && size.expandable;
  const { expanded, toggleExpanded } = size;
  const head = useMemo(
    () =>
      bare
        ? {
            start: canExpand ? (
              <DrawerExpandButton
                size={{ expandable: true, expanded, toggleExpanded }}
                inline
              />
            ) : null,
            end: <InlineCloseButton />,
            claim: claimHead,
          }
        : null,
    [bare, canExpand, expanded, toggleExpanded, claimHead],
  );

  return (
    <RouteOverlayContext.Provider value={value}>
      <OverlayCloseContext.Provider value={overlayClose}>
        {/* Covers the panel body too, so an overlay placed at this page's outlet
          finds the enclosing panel without knowing where the outlet lives. */}
        <ParentPopupContext.Provider value={popupRef}>
          <Dialog
            open
            // Expanded or not, a drawer is a modal panel over the dimmed page (owner, 2026-11-24; drawer.md "Co giãn"
            // item 9): expanding only moves its left edge to the sidebar's, so a click on the dimmed sidebar closes it
            // as it does beside a drawer of normal width.
            onOpenChange={(open) => {
              if (!open)
                void close().catch((error: unknown) => {
                  console.error('Failed to close route overlay', error);
                });
            }}
          >
            <DialogPortal ref={setPortal}>
              {/* Each nested panel needs its own backdrop above its parent panel. */}
              {/* Application change (docs/design/drawer.md, "Hết khựng"): a drawer's backdrop dims without blurring. Blurring
                the whole page behind a full-height panel cost frames on a slow CPU (14 janky frames down to 6 with the
                blur off, measured 2026-11-22), and the page should stay legible beside the drawer. */}
              <DialogOverlay
                forceRender
                // The blur comes from the unlayered overlay rule in styles.css, which a utility cannot override; the
                // drawer's overlay is marked for its own rule there.
                data-presentation={drawer ? 'drawer' : 'dialog'}
                className={cn(again && 'data-open:animate-none')}
              />
              <DialogPrimitive.Popup
                ref={attachPopup}
                data-slot='route-overlay-content'
                data-presentation={drawer ? 'drawer' : 'dialog'}
                data-form={identity ? 'identity' : undefined}
                // Under a finger the panel itself takes focus: no ring on the close button and no on-screen keyboard
                // jumping over a bottom sheet the person has not read yet (responsive review 2026-11-21). A keyboard or
                // a mouse keeps the default, the first field.
                // Application change (owner review 2026-11-24): a drawer always focuses its own panel. Its first tabbable
                // element is the resize handle on its left edge, and focusing it on open drew the handle's line down the
                // whole edge whenever the drawer opened from an address. The panel draws nothing on a focus that came from
                // code or a pointer; Tab then reaches the handle, and only that draws a ring (see `drawer-resize.tsx`).
                initialFocus={(openType) =>
                  drawer ||
                  (openType !== 'keyboard' &&
                    typeof window.matchMedia === 'function' &&
                    window.matchMedia('(pointer: coarse)').matches)
                    ? (popupRef.current ?? true)
                    : true
                }
                finalFocus={() => {
                  const previous = previousFocusRef.current;
                  if (parentPopup?.current) {
                    return previous?.isConnected &&
                      parentPopup.current.contains(previous)
                      ? previous
                      : parentPopup.current;
                  }
                  return true;
                }}
                className={cn(
                  identity
                    ? // The identity dialog: its own frame, size and phone sheet (`#components/overlay`).
                      [IDENTITY_PANEL, OVERLAY_SIZE[overlaySize ?? 'md']]
                    : [
                        // The frame of `DialogContent` (position, surface, ring, motion), laid out as a column so the header and
                        // footer stay fixed while only the body scrolls within the viewport cap.
                        'fixed top-1/2 left-1/2 z-50 w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:zoom-in-95',
                        // Route dialogs hold the 5-8 field forms of guideline I1, hence wider than the plain dialog's default.
                        'flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl',
                      ],
                  // Application change (owner, 2026-11-21: phone and tablet are first-class): below 640px a dialog is a
                  // bottom sheet across the full width, its footer within thumb reach and clear of the home indicator.
                  !drawer &&
                    !identity &&
                    'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[calc(100dvh-0.75rem)] max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] max-sm:data-open:zoom-in-100 max-sm:data-open:slide-in-from-bottom-8',
                  // The viewport constraints are deliberate; all ordinary styling uses theme tokens.
                  drawer &&
                    'top-0 right-0 left-auto h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 rounded-none sm:max-w-xl data-open:slide-in-from-right-12 data-open:zoom-in-100',
                  // Application change (drawer.md, "Hết khựng"): the drawer slides the last 3rem in over 150ms, easing out;
                  // closing stays instant, as the owner asked. Reduced motion skips the slide. It does not come from outside
                  // the screen: the first frame then showed nothing of it, and the record was seen 150 to 200ms late
                  // (owner, 2026-12-26: the motion must not make the content late).
                  // Only the entrance animation is timed: no transition on the panel, so its width follows a dragged edge
                  // frame by frame (`transition: all 200ms` left the edge up to 93px behind the pointer, 2026-11-22).
                  // Application change (numbering, brief-2): a dialog still fades in, but a drawer never does. Its panel
                  // was see-through (opacity 0.44 at the first frame, measured 2026-12-15), so the page showed through the
                  // drawer while it slid in; a drawer's background is solid from its first frame.
                  drawer ? 'data-open:fade-in-100' : 'data-open:fade-in-0',
                  drawer &&
                    'transition-none duration-150 ease-out motion-reduce:data-open:animate-none',
                  // The resize handle sits half outside the left edge; a drawer has no rounded corners to clip.
                  drawer && 'overflow-visible',
                  // Application change (owner review 2026-11-24): when Tab puts focus on the resize handle, the `--ring`
                  // goes round the whole panel, drawn inside its edges by a layer above the content, because a drawer
                  // pinned to the right edge would show an outer ring only on its left side.
                  drawer &&
                    'after:pointer-events-none after:absolute after:inset-0 after:z-20 after:ring-2 after:ring-ring after:ring-inset after:hidden has-[[data-slot=drawer-resize-handle]:focus-visible]:after:block',
                  className,
                  again && 'data-open:animate-none',
                )}
                style={size.style}
                data-expanded={size.expanded ? '' : undefined}
              >
                {drawer ? <DrawerResizeHandle size={size} /> : null}
                {/* The regions reproduce `DialogContent`'s `p-6 gap-5` around the dialog primitives, split so the body can
                  scroll on its own: the header and body own the padding, and the body's top padding is the gap. */}
                {identity ? (
                  <>
                    <div data-slot='route-overlay-header' className='contents'>
                      {header ?? (
                        <OverlayHeader
                          title={title}
                          description={description}
                        />
                      )}
                    </div>
                    <OverlayBody data-slot='route-overlay-body'>
                      {children}
                    </OverlayBody>
                    {(footer ??
                      (status ? <OverlayFooter {...status} /> : null)) !=
                      null && (
                      <footer
                        data-slot='route-overlay-footer'
                        className='shrink-0'
                      >
                        {footer ?? <OverlayFooter {...status!} />}
                      </footer>
                    )}
                  </>
                ) : (
                  <DrawerFrame drawer={drawer}>
                    <header
                      data-slot='route-overlay-header'
                      // A bare drawer has no visible head: its body's record head holds the title and the two buttons.
                      // Application change (docs/design/lam-lai-5-module.md, "Phần chung"): every other head is ONE row, the
                      // expand button, the title (one line, ellipsis) and the close button on the same centre line, the
                      // title's left edge on the body's (px-6).
                      className={cn(
                        'shrink-0',
                        bare
                          ? 'sr-only'
                          : 'flex items-center gap-2 pt-4 pr-4 pl-4',
                      )}
                    >
                      {!bare && drawer && size.expandable ? (
                        <DrawerExpandButton size={size} inline />
                      ) : null}
                      <DialogHeader
                        className={cn(
                          'min-w-0 flex-1',
                          !bare &&
                            !(drawer && size.expandable) &&
                            'pl-[calc(var(--overlay-pad)-1rem)]',
                        )}
                      >
                        <DialogTitle className='truncate py-0.5 text-16! leading-6'>
                          {title}
                        </DialogTitle>
                        {description != null && (
                          <DialogDescription>{description}</DialogDescription>
                        )}
                      </DialogHeader>
                      {bare ? null : <InlineCloseButton />}
                    </header>
                    <div
                      data-slot='route-overlay-body'
                      className={cn(
                        'min-h-0 flex-1 overflow-y-auto',
                        // Density rule (components.md "Mật độ"): a drawer's inner margin is 16px, 24px from 64rem wide
                        // (`--overlay-pad`, styles.css); a dialog keeps 24px.
                        !bare && 'px-(--overlay-pad) pt-4 pb-4',
                        // The drawer's content lays itself out by the drawer's width, not the screen's (drawer.md item 7):
                        // `@3xl/drawer:` and the like inside.
                        drawer && '@container/drawer',
                      )}
                    >
                      <DrawerHeadContext.Provider value={head}>
                        {children}
                      </DrawerHeadContext.Provider>
                    </div>
                    {footer != null && (
                      <footer
                        data-slot='route-overlay-footer'
                        className='shrink-0'
                      >
                        {/* `DialogFooter` pulls itself out of `DialogContent`'s padding with negative margins; here it
                        already sits at the panel's edges, and the panel clips the corners. */}
                        {/* Application change (docs/design/lam-lai-5-module.md): a drawer's foot is one row, "Huỷ" then the primary
                        button, on the right at every width (the dialog footer stacks them on a phone). */}
                        <DialogFooter
                          className={cn(
                            'mx-0 mb-0 rounded-none',
                            drawer && 'flex-row items-center justify-end',
                          )}
                        >
                          {footer}
                        </DialogFooter>
                      </footer>
                    )}
                  </DrawerFrame>
                )}
                {/* Only the identity dialog keeps its corner buttons; every other head carries them inline. */}
                {(identity || bare) && !headControls ? (
                  <>
                    {drawer ? <DrawerExpandButton size={size} /> : null}
                    {closeButton}
                  </>
                ) : null}
              </DialogPrimitive.Popup>
            </DialogPortal>
          </Dialog>
        </ParentPopupContext.Provider>
      </OverlayCloseContext.Provider>
    </RouteOverlayContext.Provider>
  );
}

/** Ends a `RouteOverlayHost`'s reach, so a route rendered inside one that is not hosted builds its own overlay. */
export function RouteOverlayHostBoundary({
  children,
}: {
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <RouteOverlayHostContext.Provider value={null}>
      {children}
    </RouteOverlayHostContext.Provider>
  );
}
