import { Suspense, useState, type ReactElement } from 'react';

import { usePrintAccess, type PrintTarget } from './model.js';
import { LazyPrintDialog } from './lazy-print-dialog.js';


interface Started {
  readonly target: PrintTarget;
  readonly title: string;
}

/**
 * Opens the print screen for a target (`PrintDialog`). `can` is whether the person may print at all (`erp.print` `print`):
 * a screen shows its "In" only then. The dialog's code is read when it is first opened.
 */
export function usePrint(): {
  readonly can: boolean;
  readonly start: (target: PrintTarget, title: string) => void;
  readonly dialog: ReactElement | null;
} {
  const access = usePrintAccess();
  const [started, setStarted] = useState<Started>();
  const [open, setOpen] = useState(false);
  return {
    can: access?.print === true,
    start: (target, title) => {
      setStarted({ target, title });
      setOpen(true);
    },
    dialog: started ? (
      <Suspense fallback={null}>
        <LazyPrintDialog
          open={open}
          onOpenChange={setOpen}
          target={started.target}
          title={started.title}
        />
      </Suspense>
    ) : null,
  };
}
