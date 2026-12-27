import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, Loader2, Send } from 'lucide-react';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useInRouterContext, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { useSendRefused } from '#components/approval/send-refused';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Kbd } from '#components/ui/kbd';
import { WorkReturnButton } from '../../pages/work/work-form-bar.js';
import { DraftFootContext } from './draft-foot.js';

export interface DocBarMenuItem {
  readonly key: string;
  readonly label: ReactNode;
  /** Written after the label on a screen with a keyboard ("Ctrl Shift S"). */
  readonly shortcut?: string;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
}

/**
 * The save bar at the foot of a document pane (docs/design/accounting-ui.md, "Thanh lưu dưới"), sticky to the bottom of
 * the frame. It never says "nothing changed": untouched it shows what the person needs to see (the total, what is left
 * to allocate, Debit and Credit: `summary`); the words "Đã sửa N ô, chưa lưu" appear only when something was edited; with
 * errors it says how many and a click goes to the next. On the right the quiet "Bỏ thay đổi" (hidden under 40rem of
 * pane) and the main button, split in two: the first action and an arrow that opens the others ("Lưu và duyệt").
 * Shortcuts are written in the buttons on a screen with a keyboard and hidden under a finger. `Ctrl S` runs the main
 * action and `Ctrl Shift S` the first of `menu`.
 */
/** The id `DocTotals` gives its card, which the bar watches. */
const TOTALS_ID = 'doc-totals';

/**
 * Whether the totals card is inside the viewport. The bar draws a total only while the card is out of sight (rule "a total
 * is drawn once"): a phone that has scrolled to the card does not see the same figure twice, a phone that has not gets it
 * in the bar. Without an `IntersectionObserver`, or without a card, it is `false` and the bar keeps its figure.
 */
function useTotalsInView(watch: boolean): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!watch || typeof IntersectionObserver === 'undefined') return;
    let observer: IntersectionObserver | undefined;
    let frame = 0;
    // The card can mount after the bar (a form loads its lines first): look again until it is there.
    const attach = (tries: number): void => {
      const card = document.getElementById(TOTALS_ID);
      if (!card) {
        if (tries > 0) frame = requestAnimationFrame(() => attach(tries - 1));
        return;
      }
      observer = new IntersectionObserver(
        (entries) => setInView(entries.some((entry) => entry.isIntersecting)),
        { threshold: 0.6 },
      );
      observer.observe(card);
    };
    attach(60);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [watch]);
  return watch && inView;
}

interface DocBarProps {
  /** Untouched: the figure the person needs (the total, the unallocated amount, Nợ and Có). */
  readonly summary?: ReactNode;
  /**
   * Untouched: a figure that the totals card in the right column already holds from 64rem of pane (what is left to
   * allocate). The bar draws it only under 64rem, where there is no column, never beside the card (rule "a total is
   * drawn once": the save bar shows a figure only when no right column does). Also hidden under 40rem of pane, where the
   * total button and the main button leave no room for a second figure.
   */
  readonly figures?: ReactNode;
  /** The number of cells edited since the last save. */
  readonly edited?: number;
  readonly errors?: number;
  /** A click on the error text goes to the next error. */
  readonly onNextError?: () => void;
  readonly onDiscard?: () => void;
  readonly discardLabel?: string;
  readonly primary: {
    readonly label: ReactNode;
    readonly onSelect: () => void;
    readonly shortcut?: string;
    readonly disabled?: boolean;
    /** `outline`: the head already holds the screen's one bold button, this one is its second. */
    readonly variant?: 'outline';
  };
  /**
   * A second main button that sends the document on, for a phone whose head has no room for it: the bar is then the two
   * buttons side by side, without the summary and "Bỏ thay đổi".
   */
  readonly send?: {
    readonly label: ReactNode;
    readonly onSelect: () => void;
    readonly disabled?: boolean;
    /** `outline`: sending is allowed but not what the screen recommends (cash that loses a deduction). */
    readonly variant?: 'outline';
  };
  /**
   * What the form asks before the document is sent on, by whichever step sends it: its own `send`, or the step of a saved
   * draft's page. It calls `run` when nothing is missing.
   */
  readonly guardSend?: (run: () => void) => void;
  /**
   * With `send`: from 40rem of pane the bar keeps its words and "Bỏ thay đổi", the three standing at the right; a phone
   * still draws the two buttons side by side. For a screen whose head holds no button of its own.
   */
  readonly sendInline?: boolean;
  /** A phone shows "Bỏ thay đổi" too; by default it is left to Esc and the leave question there. */
  readonly discardOnPhone?: boolean;
  readonly menu?: readonly DocBarMenuItem[];
  readonly busy?: boolean;
  /**
   * Under 64rem the total stands in the bar: label small, figure 18px; a click scrolls to the totals. It is drawn only while
   * the totals card (`DocTotals`, id `doc-totals`) is out of the viewport, so the figure is never on a screen twice.
   */
  readonly total?: {
    readonly label: ReactNode;
    readonly value: ReactNode;
    readonly onClick?: () => void;
  };
  /** `false` where the page already binds Ctrl S (a record page does): the keys are then only written, not bound. */
  readonly shortcuts?: boolean;
  readonly className?: string;
}

export function DocBar(props: DocBarProps): ReactElement {
  // In a saved draft's drawer the bar is the drawer's one foot (`DraftFootContext`), whatever form drew it.
  const foot = useContext(DraftFootContext);
  const anchor = useRef<HTMLSpanElement>(null);
  const [inside, setInside] = useState(false);
  const root = foot?.root;
  const register = foot?.register;
  const afterPress = foot?.afterPress;
  // Waiting for a press to end (`useFootPress`): the page's bar still stands, so this one draws nothing yet.
  const [waiting, setWaiting] = useState(false);
  useLayoutEffect(() => {
    if (!root || !register || !afterPress) return;
    if (!anchor.current || !root.contains(anchor.current)) return;
    let leave: (() => void) | undefined;
    setWaiting(true);
    const cancel = afterPress(() => {
      setInside(true);
      setWaiting(false);
      leave = register();
    });
    return () => {
      cancel();
      leave?.();
    };
  }, [root, register, afterPress]);
  // With changes, the page's own step stands: it saves first, then sends (a form's send cannot).
  const own = foot?.dirty && foot.send ? undefined : props.send;
  const step =
    foot &&
    (own ?? (foot.send && { ...foot.send, variant: props.send?.variant }));
  const guarded = <T extends { readonly onSelect: () => void }>(held: T): T =>
    props.guardSend
      ? { ...held, onSelect: () => props.guardSend?.(held.onSelect) }
      : held;
  const send = step ? guarded(step) : undefined;
  return (
    <>
      {foot ? <span ref={anchor} hidden /> : null}
      {foot && inside && foot.node ? (
        createPortal(
          <Bar
            {...props}
            send={
              // The page's own step saves first when there are changes; a form's own send cannot, so it waits.
              send
                ? {
                    ...send,
                    disabled: send.disabled || (foot.dirty && Boolean(own)),
                  }
                : undefined
            }
            sendInline
            onDiscard={foot.dirty ? props.onDiscard : undefined}
            primary={{
              ...props.primary,
              disabled: props.primary.disabled || !foot.dirty,
            }}
            edited={0}
            summary={undefined}
            figures={undefined}
            total={undefined}
          />,
          foot.node,
        )
      ) : waiting ? null : (
        <Bar {...props} send={props.send && guarded(props.send)} />
      )}
    </>
  );
}

function Bar({
  summary,
  figures,
  edited = 0,
  errors = 0,
  onNextError,
  onDiscard,
  discardLabel,
  primary,
  menu = [],
  busy = false,
  total,
  shortcuts = true,
  className,
  discardOnPhone = false,
  send,
  sendInline = false,
}: DocBarProps): ReactElement {
  const { t } = useTranslation();
  // A form opened from a work item (`?workItem=`) offers to give the work back, whatever it makes (mockup dv-q17).
  const inRouter = useInRouterContext();
  const totalsInView = useTotalsInView(Boolean(total || figures));
  // Ctrl S runs the main action, Ctrl Shift S the first of the menu. The handler is set again after every render, so
  // it always holds the latest handlers; nothing else on the page listens to these two keys.
  const firstOf = menu[0];
  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's')
        return;
      event.preventDefault();
      if (busy) return;
      if (event.shiftKey) firstOf?.onSelect();
      else primary.onSelect();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, firstOf, primary, shortcuts]);

  // Refused at "Xác nhận" the draft is saved already: "… trước khi lưu" would be wrong, and the strip says it all.
  const refused = useSendRefused();
  const left =
    errors && !refused ? (
      <button
        type='button'
        data-slot='doc-bar-errors'
        className='min-h-6 text-left text-sm font-medium text-destructive underline-offset-2 hover:underline pointer-coarse:min-h-11'
        onClick={onNextError}
      >
        {t('doc.bar.errors', { count: errors })}
      </button>
    ) : edited ? (
      <span
        data-slot='doc-bar-edited'
        className={cn(
          'text-sm text-muted-foreground',
          // With the total in the bar a phone has no room for it; the bar is the total and the button then.
          total && !totalsInView && 'hidden @min-[40rem]/doc:inline',
        )}
      >
        {t('doc.bar.edited', { count: edited })}
      </span>
    ) : figures && !totalsInView ? (
      // Under 40rem the total button already fills the bar (12 digits and the main button leave no room for a second
      // figure); the card under the lines carries it there.
      <span
        data-slot='doc-bar-figures'
        className='@max-[40rem]/doc:hidden @min-[64rem]/doc:hidden'
      >
        {figures}
      </span>
    ) : (
      summary
    );

  return (
    <div
      data-slot='doc-bar'
      className={cn(
        'sticky bottom-0 z-10 flex min-h-16 items-center gap-3 border-t bg-card px-3 py-2 @min-[40rem]/doc:px-6',
        // On a phone "Trả lại việc" takes a line of its own under the buttons.
        'has-[[data-work-return]]:max-sm:flex-wrap',
        // On a phone the sentence about what is wrong has a line of its own over the buttons (ban-cuoi 25).
        errors > 0 && 'max-sm:flex-wrap max-sm:gap-y-1',
        className,
      )}
    >
      {total && !totalsInView ? (
        <button
          type='button'
          data-slot='doc-bar-total'
          aria-label={t('doc.bar.goToTotal')}
          onClick={total.onClick}
          className='grid min-w-0 text-left @min-[64rem]/doc:hidden pointer-coarse:min-h-11'
        >
          <span className='text-xs text-muted-foreground'>{total.label}</span>
          <span className='text-16 font-bold whitespace-nowrap tabular-nums'>
            {total.value}
          </span>
        </button>
      ) : null}
      {inRouter ? <WorkReturn /> : null}
      {send && !errors && !sendInline ? null : (
        <div
          className={cn(
            'min-w-0 flex-1 text-sm',
            send && !errors && '@max-[40rem]/doc:hidden',
            errors > 0 && 'max-sm:basis-full',
          )}
        >
          {left}
        </div>
      )}
      <div
        className={cn(
          'flex items-center gap-2',
          send && !errors
            ? sendInline
              ? 'shrink-0 @max-[40rem]/doc:min-w-0 @max-[40rem]/doc:flex-1 @max-[40rem]/doc:[&>*]:flex-1'
              : 'min-w-0 flex-1 [&>*]:flex-1'
            : 'shrink-0',
          errors > 0 &&
            (send
              ? 'max-sm:min-w-0 max-sm:basis-full max-sm:[&>*]:flex-1'
              : 'max-sm:ml-auto'),
        )}
      >
        {onDiscard && (!send || sendInline) ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className={cn(
              'pointer-coarse:h-11',
              !discardOnPhone && 'hidden @min-[40rem]/doc:inline-flex',
              send && '@max-[40rem]/doc:hidden',
            )}
            onClick={onDiscard}
          >
            {discardLabel ?? t('doc.bar.discard')}
            <Kbd className='pointer-coarse:hidden'>Esc</Kbd>
          </Button>
        ) : null}
        <div className='flex'>
          <Button
            type='button'
            data-slot='doc-bar-primary'
            // Beside "Xác nhận" the save is the second button, so it takes the border and not a second filled one.
            variant={primary.variant ?? (send ? 'outline' : 'default')}
            disabled={primary.disabled || busy}
            className={cn('pointer-coarse:h-11', send && 'flex-1')}
            // The theme sets every button's radius outside the utility layer, so the joined corners go inline.
            style={
              menu.length
                ? { borderTopRightRadius: 0, borderBottomRightRadius: 0 }
                : undefined
            }
            onClick={primary.onSelect}
          >
            {busy ? (
              <Loader2 data-icon='inline-start' className='animate-spin' />
            ) : null}
            {busy ? t('doc.bar.saving') : primary.label}
            {primary.shortcut && !busy ? (
              <Kbd
                className={cn(
                  'pointer-coarse:hidden hidden @min-[40rem]/doc:inline-flex',
                  !primary.variant &&
                    !send &&
                    'bg-primary-foreground/20 text-primary-foreground',
                )}
              >
                {primary.shortcut}
              </Kbd>
            ) : null}
          </Button>
          {menu.length ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type='button'
                    aria-label={t('doc.bar.more')}
                    disabled={busy}
                    className='ml-px w-8 px-0 pointer-coarse:h-11 pointer-coarse:w-11'
                    style={{
                      borderWidth: 0,
                      borderTopLeftRadius: 0,
                      borderBottomLeftRadius: 0,
                    }}
                  />
                }
              >
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' side='top'>
                {menu.map((item) => (
                  <DropdownMenuItem
                    key={item.key}
                    disabled={item.disabled}
                    onClick={item.onSelect}
                    className='min-h-9 justify-between gap-6 pointer-coarse:min-h-11'
                  >
                    {item.label}
                    {item.shortcut ? (
                      <Kbd className='pointer-coarse:hidden'>
                        {item.shortcut}
                      </Kbd>
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        {send ? (
          <Button
            type='button'
            data-slot='doc-bar-send'
            variant={send.variant ?? 'default'}
            disabled={send.disabled || busy}
            className='pointer-coarse:h-11'
            onClick={send.onSelect}
          >
            <Send data-icon='inline-start' />
            {send.label}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function WorkReturn(): ReactElement | null {
  const [params] = useSearchParams();
  const itemId = params.get('workItem');
  return itemId ? <WorkReturnButton itemId={itemId} /> : null;
}
