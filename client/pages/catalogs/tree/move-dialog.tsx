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

import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogConfig,
} from '../config.js';
import { LinkPicker } from '../link-picker.js';
import { catalogModule } from '../modules.js';
import type { TreeItem } from './model.js';

/** "Chuyển nhánh": one field, the new parent, which lists groups only and leaves out the node and everything below it. */
export function MoveDialog({
  config,
  item,
  noun,
  onClose,
  onMove,
}: {
  readonly config: CatalogConfig & { readonly tree: NonNullable<CatalogConfig['tree']> };
  readonly item: TreeItem;
  readonly noun: string;
  readonly onClose: () => void;
  readonly onMove: (parent: string) => Promise<boolean>;
}): ReactElement {
  const { t } = useTranslation();
  const [parent, setParent] = useState<string | null>(item.parentId);
  const [busy, setBusy] = useState(false);
  const target = config.key;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('catalogs.tree.moveTitle')}</DialogTitle>
          <DialogDescription>
            {t('catalogs.tree.moveText', {
              name: item.number ? `${item.number} ${item.name}` : item.name,
            })}
          </DialogDescription>
        </DialogHeader>
        <div className='flex flex-col gap-2'>
          <span id='tree-move-label' className='text-sm font-medium'>
            {t('catalogs.tree.moveField', { noun })}
          </span>
          <LinkPicker
            target={target}
            id='tree-move-parent'
            label={t('catalogs.tree.moveField', { noun })}
            noun={noun}
            source={`documents/${config.key}/options/${config.tree.parent}`}
            noCreate
            query={{ exclude: item.id }}
            value={parent}
            onChange={(next) => setParent(next)}
            icon={CATALOG_ICONS[target]}
            tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
          />
        </div>
        <DialogFooter>
          <Button variant='outline' onClick={onClose} disabled={busy}>
            {t('catalogs.tree.cancel')}
          </Button>
          <Button
            disabled={busy || !parent || parent === item.parentId}
            onClick={() => {
              if (!parent) return;
              setBusy(true);
              void onMove(parent).finally(() => setBusy(false));
            }}
          >
            {t('catalogs.tree.moveSave')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
