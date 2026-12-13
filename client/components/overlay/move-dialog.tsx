import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import {
  PersonAvatar,
  type AvatarStackPerson,
} from '#components/person-avatar';

import { FormDialog, type FormDialogProps } from './form-dialog.js';
import { FormSection } from './form-section.js';
import { OverlayFooter, type OverlayFooterProps } from './overlay-footer.js';
import { OverlayHeader, StackLead } from './overlay-header.js';

/** Who or what is moved, with a note for anyone affected differently ("Vị trí phó không đi theo"). */
export interface MoveSubject extends AvatarStackPerson {
  readonly note?: ReactNode;
}

export interface MoveDialogProps extends Pick<
  FormDialogProps,
  'open' | 'onClose' | 'size' | 'busy' | 'dirty' | 'children'
> {
  /** The task in the small line: "Đổi đơn vị". */
  readonly eyebrow?: ReactNode;
  /** "Chuyển 3 người": the count is in the title. */
  readonly title: string;
  /** Chips under the title: where they are now. */
  readonly meta?: ReactNode;
  readonly subjects: readonly MoveSubject[];
  /** What the list of subjects is called ("Người được chuyển"). */
  readonly subjectsTitle?: ReactNode;
  readonly subjectsDescription?: ReactNode;
  /**
   * Replaces the list of subjects with a field of the page's own (the "Người" chips of Xếp vào đơn vị, which also add
   * people). The header still stacks `subjects`.
   */
  readonly subjectsField?: ReactNode;
  /** The picker of the target, with its label (a `FormField`). Placed in its own group, with no title, under the people. */
  readonly target?: ReactNode;
  /** From → to chips on one row; the sentence under them goes on its own row. */
  readonly preview?: {
    readonly from?: ReactNode;
    readonly to: ReactNode;
    readonly note?: ReactNode;
  };
  /** The footer: the primary names the count ("Chuyển 3 người"). */
  readonly footer: Omit<OverlayFooterProps, 'className'>;
}

/**
 * Moving or giving something to people (docs/design/dialogs.md, "Chọn và chuyển"): the head is the people being moved
 * as stacked avatars, the body lists them and marks anyone affected differently, then the picker of the target, then
 * the preview "from → to". The sentence that explains the preview is on its own row, never squeezed beside the chips.
 * Anything else the task needs (a checkbox, a job title) goes in `children`, after the target.
 */
export function MoveDialog({
  open,
  onClose,
  size = 'md',
  busy,
  dirty,
  eyebrow,
  title,
  meta,
  subjects,
  subjectsTitle,
  subjectsDescription,
  subjectsField,
  target,
  preview,
  footer,
  children,
}: MoveDialogProps): ReactElement {
  const { t } = useTranslation();
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      size={size}
      busy={busy}
      dirty={dirty}
      header={
        <OverlayHeader
          lead={<StackLead people={subjects} />}
          eyebrow={eyebrow}
          title={title}
          meta={meta}
        />
      }
      footer={<OverlayFooter {...footer} />}
    >
      {subjectsField ? (
        <FormSection>{subjectsField}</FormSection>
      ) : (
        <FormSection
          title={
            subjectsTitle ??
            t('overlay.moveSubjects', { count: subjects.length })
          }
          description={subjectsDescription}
        >
          <ul
            data-slot='move-subjects'
            className='-my-1 flex max-h-44 flex-col overflow-y-auto'
          >
            {subjects.map((subject) => (
              <li
                key={subject.id}
                className='flex min-h-11 items-center gap-2.5 py-1'
              >
                <PersonAvatar
                  id={subject.id}
                  name={subject.name}
                  size={32}
                  decorative
                />
                <span className='flex min-w-0 flex-col'>
                  <span className='text-sm font-medium break-words'>
                    {subject.name}
                  </span>
                  {subject.note ? (
                    <span className='text-xs text-muted-foreground'>
                      {subject.note}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </FormSection>
      )}
      {/* One field in a group: no group title, the field's own label names it (docs/design/dialogs.md, "Thẳng hàng"). */}
      {target ? <FormSection>{target}</FormSection> : null}
      {children}
      {preview ? (
        <div
          data-slot='move-preview'
          className='flex flex-col gap-2 rounded-lg bg-muted p-3'
        >
          <div className='flex flex-wrap items-center gap-2'>
            {preview.from}
            {preview.from ? (
              <ArrowRight
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            ) : null}
            {preview.to}
          </div>
          {preview.note ? (
            <p className='text-xs leading-[1.45] text-muted-foreground'>
              {preview.note}
            </p>
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  );
}
