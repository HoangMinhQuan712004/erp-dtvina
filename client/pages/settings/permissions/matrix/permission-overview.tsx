import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { DetailDrawer, EmptyLine } from '#components/list-detail';

import { EMPTY_ACCESS } from '../model.js';
import { ModulePanel } from './module-panel.js';
import { draftOf, visibleSections } from './modules.js';
import { Overview } from './overview.js';
import { LegendButton } from './parts.js';
import type { PermissionOverviewProps } from './types.js';
import { useMatrixModel, useModuleDescription } from './use-model.js';

const NO_CHANGES: ReadonlySet<string> = new Set();

/**
 * Tổng quan, read-only, of a role or of a person's effective access (mục 6): the modules with any permission, one card
 * per subsystem, each module opening its DetailDrawer with where the access comes from. Embed it in a row (`flex`).
 */
export function PermissionOverview({
  catalog,
  adminItems,
  matrix,
  sourceOf,
}: PermissionOverviewProps): ReactElement {
  const { t } = useTranslation();
  const describe = useModuleDescription();
  const model = useMatrixModel(catalog, adminItems);
  const draft = useMemo(() => draftOf(model, matrix), [model, matrix]);
  const sections = useMemo(
    () =>
      visibleSections(model, draft, { query: '', granted: true, risk: false }),
    [model, draft],
  );
  const [openKey, setOpenKey] = useState<string>();
  const module = openKey ? model.byKey.get(openKey) : undefined;
  return (
    <div className='flex min-h-0 flex-1'>
      <div className='flex min-w-0 flex-1 flex-col gap-3'>
        {sections.length ? (
          <>
            <div className='flex justify-end'>
              <LegendButton />
            </div>
            <Overview
              sections={sections}
              draft={draft}
              changed={NO_CHANGES}
              editing={false}
              selected={openKey}
              riskMode={false}
              onOpen={setOpenKey}
            />
          </>
        ) : (
          <EmptyLine>{t('permissionMatrix.empty.noPermissions')}</EmptyLine>
        )}
      </div>
      <DetailDrawer
        open={Boolean(module)}
        title={module?.title ?? ''}
        description={
          module
            ? describe(
                module,
                model.sections.find((item) => item.key === module.section)
                  ?.title ?? '',
              )
            : undefined
        }
        onClose={() => setOpenKey(undefined)}
      >
        {module ? (
          <ModulePanel
            module={module}
            access={draft[module.key] ?? EMPTY_ACCESS}
            editing={false}
            sources={sourceOf?.(module.key)}
          />
        ) : null}
      </DetailDrawer>
    </div>
  );
}
