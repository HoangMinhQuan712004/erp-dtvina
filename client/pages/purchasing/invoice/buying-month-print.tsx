import { useTranslation } from '@nocobase/i18n/client';
import { Printer } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { usePrint } from '#components/print/use-print';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { useFeatureOff } from '#lib/features';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { MapPin } from 'lucide-react';

const monthNow = (): string => new Date().toLocaleDateString('sv').slice(0, 7);

/**
 * "In bảng kê theo tháng" of the purchase invoice list: the merged Mẫu số 02/TNDN of the approved buying lists of one month, for one
 * place of buying or all of them (server/print/buying-month-data.ts). Nothing while the item "Bảng kê thu mua" is off or for someone
 * who may not print.
 */
export function BuyingMonthPrint(): ReactElement | null {
  const { t } = useTranslation();
  const off = useFeatureOff('buyingLists');
  const print = usePrint();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(monthNow);
  const [place, setPlace] = useState<string | null>(null);
  if (off || !print.can) return null;
  const title = t('purchasingScreens.invoice.buyingList.printMonth');
  return (
    <>
      <Button
        type='button'
        variant='outline'
        data-slot='buying-month-print'
        className='pointer-coarse:min-h-11 pointer-coarse:min-w-11'
        onClick={() => setOpen(true)}
      >
        <Printer aria-hidden />
        <span className='max-sm:sr-only'>{title}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {t('purchasingScreens.invoice.buyingList.monthHint')}
            </DialogDescription>
          </DialogHeader>
          <div className='grid gap-3'>
            <label className='grid gap-1 text-sm'>
              {t('purchasingScreens.invoice.buyingList.month')}
              <Input
                type='month'
                value={month}
                onChange={(event) => setMonth(event.target.value)}
              />
            </label>
            <LinkPicker
              target='buyingPlace'
              noCreate
              label={t('purchasingScreens.invoice.buyingList.place')}
              noun={t('purchasingScreens.invoice.buyingList.place')}
              source='documents/purchaseInvoice/options/buyingPlace'
              value={place}
              onChange={(id) => setPlace(id)}
              icon={MapPin}
              tone='blue'
              clearable
              emptyText={t('purchasingScreens.invoice.buyingList.allPlaces')}
            />
          </div>
          <DialogFooter>
            <Button
              type='button'
              variant='ghost'
              onClick={() => setOpen(false)}
            >
              {t('purchasingScreens.invoice.buyingList.cancel')}
            </Button>
            <Button
              type='button'
              disabled={!month}
              onClick={() => {
                setOpen(false);
                print.start(
                  {
                    kind: 'report',
                    report: 'buyingListMonth',
                    filters: { month, ...(place ? { place } : {}) },
                    fileName: `bang-ke-thu-mua-${month}`,
                    title: t('purchasingScreens.invoice.buyingList.monthTitle'),
                  },
                  t('purchasingScreens.invoice.buyingList.monthTitle'),
                );
              }}
            >
              {t('purchasingScreens.invoice.buyingList.print')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {print.dialog}
    </>
  );
}
