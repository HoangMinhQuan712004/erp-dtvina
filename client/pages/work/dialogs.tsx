/** "Trả lại việc" with its reason, and "Giao cho ai?" for several items at once. */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Textarea } from '#components/ui/textarea';

import { PeopleList, type PickerChoice } from './assignee.js';

export function ReturnDialog({
  open,
  busy,
  onClose,
  onConfirm,
  title,
  hint,
}: {
  /** Words for another kind of return, such as a document sent back from "Duyệt". */
  readonly title?: string;
  readonly hint?: string;
  readonly open: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (reason: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setReason('');
          onClose();
        }
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>
            {title ?? t('workPage.drawer.returnTitle')}
          </DialogTitle>
          <DialogDescription>
            {hint ?? t('workPage.drawer.returnHint')}
          </DialogDescription>
        </DialogHeader>
        <Textarea
          autoFocus
          rows={3}
          value={reason}
          maxLength={500}
          aria-label={t('workPage.drawer.reason')}
          placeholder={t('workPage.drawer.reason')}
          onChange={(event) => setReason(event.target.value)}
        />
        <DialogFooter>
          <Button
            className='pointer-coarse:min-h-11'
            disabled={busy || !reason.trim()}
            onClick={() => {
              onConfirm(reason.trim());
              setReason('');
            }}
          >
            {t('workPage.drawer.returnConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function GiveDialog({
  open,
  unitId,
  count,
  onClose,
  onPick,
}: {
  readonly open: boolean;
  readonly unitId: string;
  readonly count: number;
  readonly onClose: () => void;
  readonly onPick: (choice: PickerChoice) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className='max-h-[80svh] overflow-y-auto sm:max-w-sm'>
        <DialogHeader>
          <DialogTitle>{t('workPage.bulk.title', { count })}</DialogTitle>
        </DialogHeader>
        {open ? <PeopleList unitId={unitId} onPick={onPick} /> : null}
      </DialogContent>
    </Dialog>
  );
}
