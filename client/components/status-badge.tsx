import {
  useContext,
  type ComponentProps,
  type CSSProperties,
  type ReactElement,
} from 'react';
import { cn } from 'cn';
import type { DocumentStatus } from '#components/document-status';
import { WaitingForContext } from '#components/status-waiting';
import { Badge } from '#components/ui/badge';

const tones = {
  neutral: 'border-border bg-muted text-muted-foreground',
  info: 'border-primary/15 bg-primary/8 text-primary',
  warning:
    'border-(--status-warning)/20 bg-(--status-warning-background) text-(--status-warning)',
  success:
    'border-(--status-success)/20 bg-(--status-success-background) text-(--status-success)',
  // A refusal or a failure, such as a denied audit event.
  danger: 'border-destructive/20 bg-destructive/10 text-destructive',
};

/**
 * Quiet semantic status labels; reserve solid primary fills for actions. `size='sm'` is the small badge, for a status
 * beside a title or on a dense card (`data-size` in `client/styles.css`). `status` draws a document's status in its
 * own colour (`#components/document-status`) and takes precedence over `tone`. Every table, document page and process
 * diagram uses that one palette for a document's status; an approval's or an assignment's own state is a person's work,
 * not the document's, and takes a `tone` instead.
 */
export function StatusBadge({
  tone = 'neutral',
  status,
  size,
  dot = true,
  className,
  style,
  children,
  ...props
}: Omit<ComponentProps<typeof Badge>, 'variant'> & {
  readonly tone?: keyof typeof tones;
  readonly status?: DocumentStatus;
  readonly size?: 'sm';
  /** The 6px dot before the text (default); a badge that is not a state of a record turns it off. */
  readonly dot?: boolean;
}): ReactElement {
  const waiting = useContext(WaitingForContext);
  return (
    <Badge
      {...props}
      data-size={size}
      data-status={status}
      data-dot={dot ? '' : undefined}
      variant='outline'
      className={cn(status === undefined && tones[tone], className)}
      style={
        status === undefined
          ? style
          : ({
              ...style,
              '--badge-status': `var(--status-${status})`,
              '--badge-status-foreground': `var(--status-${status}-foreground)`,
            } as CSSProperties)
      }
    >
      {status === 'review' && waiting ? waiting : children}
    </Badge>
  );
}
