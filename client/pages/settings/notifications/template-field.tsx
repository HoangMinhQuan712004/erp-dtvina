import { cn } from 'cn';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type ReactElement,
  type Ref,
} from 'react';

import { Textarea } from '#components/ui/textarea';

import { segmentsOf, type Segment } from './model.js';

/** How a segment is drawn behind the text: known variables as tinted chips, anything broken in the destructive tone. */
function segmentClass(segment: Segment): string | undefined {
  if (segment.kind === 'variable' && segment.known)
    return 'rounded-sm bg-tone-blue-surface text-tone-blue-foreground';
  if (segment.kind !== 'text')
    return 'rounded-sm bg-destructive/10 text-destructive underline decoration-wavy underline-offset-2';
  return undefined;
}

/** A text with its `{{variables}}` drawn as chips, for the content as it is shown outside the editor. */
export function HighlightedText({
  text,
  known,
  className,
}: {
  readonly text: string;
  readonly known: ReadonlySet<string>;
  readonly className?: string;
}): ReactElement {
  return (
    <span className={cn('whitespace-pre-wrap break-words', className)}>
      {segmentsOf(text, known).map((segment, index) => (
        <span key={index} className={segmentClass(segment)}>
          {segment.text}
        </span>
      ))}
    </span>
  );
}

/**
 * A title or body field whose `{{variables}}` show as coloured chips inside it, so nobody edits half of one by
 * mistake (docs/design/notification-settings.md, "Sửa trên giao diện").
 *
 * The field is the shadcn `Textarea` with transparent text over a layer that draws the same text with the variables
 * tinted: typing, selection, IME composition, undo and the caret stay the browser's own, and the layer only paints.
 * Both share the textarea's padding, font, border width and wrapping, and the layer follows its scroll. Chips take no
 * padding or weight of their own, so they never shift a character. The title is a one-line field: Enter does not
 * insert a line break and pasted breaks become spaces.
 */
export function TemplateField({
  value,
  onValueChange,
  known,
  singleLine = false,
  className,
  ref,
  ...props
}: Omit<ComponentProps<'textarea'>, 'value' | 'onChange'> & {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly known: ReadonlySet<string>;
  readonly singleLine?: boolean;
  readonly ref?: Ref<HTMLTextAreaElement>;
}): ReactElement {
  const layerRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const segments = useMemo(() => segmentsOf(value, known), [value, known]);
  const follow = () => {
    const layer = layerRef.current;
    const field = fieldRef.current;
    if (layer && field) {
      layer.scrollTop = field.scrollTop;
      layer.scrollLeft = field.scrollLeft;
    }
  };
  useLayoutEffect(follow);
  return (
    <div className='relative min-w-0 rounded-lg dark:bg-input/30'>
      <div
        ref={layerRef}
        aria-hidden
        data-slot='template-field-layer'
        className={cn(
          'pointer-events-none absolute inset-0 overflow-hidden rounded-lg border border-transparent px-2.5 py-2 text-base break-words whitespace-pre-wrap text-foreground md:text-sm',
        )}
      >
        {segments.map((segment, index) => (
          <span key={index} className={segmentClass(segment)}>
            {segment.text}
          </span>
        ))}
        {/* A trailing line break in the field still takes a line here. */}
        {'\n'}
      </div>
      <Textarea
        {...props}
        ref={(node) => {
          fieldRef.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        rows={singleLine ? 1 : props.rows}
        value={value}
        spellCheck={false}
        onScroll={follow}
        onKeyDown={(event) => {
          if (
            singleLine &&
            event.key === 'Enter' &&
            !event.nativeEvent.isComposing
          )
            event.preventDefault();
          props.onKeyDown?.(event);
        }}
        onChange={(event) =>
          onValueChange(
            singleLine
              ? event.target.value.replace(/\r?\n/gu, ' ')
              : event.target.value,
          )
        }
        className={cn(
          'relative break-words whitespace-pre-wrap text-transparent caret-foreground selection:bg-primary/25 dark:bg-transparent',
          singleLine ? 'min-h-0 resize-none' : 'min-h-24',
          className,
        )}
      />
    </div>
  );
}
