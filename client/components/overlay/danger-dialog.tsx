import { useTranslation } from '@nocobase/i18n/client';
import {
  Fragment,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';

import { FormDialog } from './form-dialog.js';
import { FormField } from './field.js';
import { OverlayFooter } from './overlay-footer.js';
import { DangerLead, OverlayHeader } from './overlay-header.js';
import type { OverlaySize } from './overlay-context.js';

/** One way to settle a danger dialog. The safe one comes first and is chosen at the start. */
export interface DangerOption {
  readonly value: string;
  /** The name of the choice, one line: "Tắt tài khoản". */
  readonly label: ReactNode;
  /** What it does, one sentence. */
  readonly description?: ReactNode;
  /** The words on the primary button when this option is chosen: "Tắt 2 tài khoản". */
  readonly action: string;
  /** Red for an option that cannot be taken back. */
  readonly destructive?: boolean;
  /** The text to type before this option can be confirmed; only for what cannot be undone and has a history. */
  readonly confirmText?: string;
  /** The footer's note while this option is chosen; replaces the dialog's `note`. */
  readonly note?: ReactNode;
  /** Cannot be chosen, such as after the server refused it; the choice falls back to the first one that can. */
  readonly disabled?: boolean;
  /** Shown under the option, such as why the server refused it. */
  readonly after?: ReactNode;
}

export interface DangerDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** The question: "Tắt tài khoản của Mai Xuân Trường?" It is the accessible name. */
  readonly title: string;
  /** The small line above it: "Tắt hoặc xoá tài khoản". */
  readonly eyebrow?: ReactNode;
  /** Chips that say what the record is: the unit, "Chưa đăng nhập lần nào". */
  readonly meta?: ReactNode;
  /** The concrete consequences for this record, one sentence each ("Đang nhận việc tự động ở Tổ bán lẻ"). Never generic. */
  readonly consequences?: readonly ReactNode[];
  /** Anything else the body shows, under the consequences: a list of people, a result. */
  readonly children?: ReactNode;
  /** One or more ways to settle it. One option means no choice to show. */
  readonly options: readonly DangerOption[];
  readonly onConfirm: (value: string) => void;
  readonly busy?: boolean;
  /** A server error that belongs to no field. */
  readonly error?: ReactNode;
  /** `neutral` for an action that restores something (enabling an account): a primary button, no red. */
  readonly tone?: 'danger' | 'neutral';
  /** Replaces the red tile of the head (a person's avatar for a neutral action on one account). */
  readonly lead?: ReactNode;
  /**
   * Said on the left of the footer, for what cannot be undone ("Không hoàn tác được"). It shows only while an option
   * marked `destructive` is chosen; a safe option says nothing unless it has its own `note`.
   */
  readonly note?: ReactNode;
  readonly size?: OverlaySize;
  /** The footer's primary button is disabled while this is true (nothing to do). */
  readonly disabled?: boolean;
}

/**
 * Before something is lost or locked (docs/design/dialogs.md, "Nguy hiểm"): a red tile and the question, the
 * concrete consequences of this record, the safer option first and already chosen, a red button that names the action,
 * and a field to type the name only when the action cannot be undone and the record has a history. Replaces
 * `ConfirmAction` for deleting and disabling. The primary button's label, colour and typed text follow the chosen option.
 */
export function DangerDialog({
  open,
  onClose,
  title,
  eyebrow,
  meta,
  consequences = [],
  children,
  options,
  onConfirm,
  busy = false,
  error,
  tone = 'danger',
  lead,
  note,
  size = 'sm',
  disabled = false,
}: DangerDialogProps): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const [chosen, setChosen] = useState(options[0]?.value);
  const [typed, setTyped] = useState('');
  // The options can change after the dialog opens (the checks arrive): a choice that is gone falls back to the first,
  // the safe one, and the radio shows the same option the primary button names.
  const option =
    options.find((item) => item.value === chosen && !item.disabled) ??
    options.find((item) => !item.disabled) ??
    options[0];
  const mustType = option?.confirmText;
  const typedOk =
    !mustType ||
    typed.trim().toLocaleLowerCase() === mustType.toLocaleLowerCase();
  // One option: a danger dialog's only action is the dangerous one. Several: only an option marked `destructive` is
  // red, so the safe way offered first (disable rather than delete) keeps the ordinary primary button.
  const destructive =
    tone === 'danger' &&
    (options.length > 1
      ? option?.destructive === true
      : (option?.destructive ?? true));
  return (
    <FormDialog
      open={open}
      onClose={() => {
        setTyped('');
        onClose();
      }}
      size={size}
      busy={busy}
      role='alertdialog'
      header={
        <OverlayHeader
          lead={lead ?? (tone === 'danger' ? <DangerLead /> : undefined)}
          eyebrow={eyebrow}
          title={title}
          meta={meta}
        />
      }
      footer={
        <OverlayFooter
          cleanText={
            option?.note ?? (option?.destructive ? note : undefined) ?? ' '
          }
          primary={{
            label: option?.action ?? '',
            destructive,
            busy,
            pendingLabel: t('overlay.working'),
            disabled: disabled || !typedOk || !option,
            onClick: () => option && onConfirm(option.value),
          }}
        />
      }
    >
      {error}
      {consequences.length ? (
        <ul
          data-slot='danger-consequences'
          className='flex list-disc flex-col gap-1.5 pl-5 text-sm leading-[1.5] marker:text-muted-foreground'
        >
          {consequences.map((item, index) => (
            // eslint-disable-next-line @eslint-react/no-array-index-key -- a fixed list of sentences, never reordered
            <li key={index}>{item}</li>
          ))}
        </ul>
      ) : null}
      {children}
      {options.length > 1 ? (
        <RadioGroup
          value={option?.value}
          disabled={busy}
          onValueChange={(next) => {
            setChosen(String(next));
            setTyped('');
          }}
          aria-label={title}
          className='grid gap-2'
        >
          {options.map((item) => (
            <Fragment key={item.value}>
              <Label
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm font-normal has-data-checked:border-primary has-data-checked:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/40',
                  item.disabled && 'cursor-not-allowed opacity-60',
                )}
              >
                <RadioGroupItem
                  value={item.value}
                  disabled={item.disabled}
                  className='mt-0.5'
                />
                <span className='flex min-w-0 flex-col gap-0.5'>
                  <span className='font-medium'>{item.label}</span>
                  {item.description ? (
                    <span className='text-xs leading-[1.45] text-muted-foreground'>
                      {item.description}
                    </span>
                  ) : null}
                </span>
              </Label>
              {item.after}
            </Fragment>
          ))}
        </RadioGroup>
      ) : null}
      {mustType ? (
        <FormField
          id={`${id}-confirm`}
          label={t('overlay.typeToConfirm', { value: mustType })}
        >
          <Input
            id={`${id}-confirm`}
            value={typed}
            autoComplete='off'
            spellCheck={false}
            disabled={busy}
            onChange={(event) => setTyped(event.target.value)}
          />
        </FormField>
      ) : null}
    </FormDialog>
  );
}
