import { createRoot } from 'react-dom/client';
import {
  createTestI18nRuntime,
  TestI18nProvider,
} from '@nocobase/i18n/testing';

import { Button } from '../../client/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../../client/components/ui/dialog';
import { Input } from '../../client/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../../client/components/ui/sheet';
import { focusPanelsOpenedByTouch } from '../../client/lib/touch-dialog-focus';
import enUS from '../../client/locales/en-US';
import '../../client/styles.css';

// A server-free fixture for the first focus of a dialog and a sheet (client/lib/touch-dialog-focus.ts):
// tests/playwright/touch-focus.test.ts opens each by a tap and by a click.
document.documentElement.dataset.theme = 'default';
focusPanelsOpenedByTouch();
const runtime = await createTestI18nRuntime({
  application: { namespace: '@nocobase/app-template-default', resources: enUS },
});

export default function Fixture() {
  return (
    <main className='flex gap-3 p-6'>
      <Dialog>
        <DialogTrigger render={<Button />}>Open dialog</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dialog</DialogTitle>
          </DialogHeader>
          <Input aria-label='Dialog field' />
        </DialogContent>
      </Dialog>
      <Sheet>
        <SheetTrigger render={<Button variant='outline' />}>
          Open sheet
        </SheetTrigger>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Sheet</SheetTitle>
          </SheetHeader>
          <Input aria-label='Sheet field' />
        </SheetContent>
      </Sheet>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <TestI18nProvider runtime={runtime}>
    <Fixture />
  </TestI18nProvider>,
);
