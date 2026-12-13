import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';
import { useNavigate, useOutletContext } from 'react-router';

import { LifecycleDiagram } from '#components/lifecycle-diagram';
import { RouteDrawer } from '#components/route-drawer';

import { STATE_KIND, useProcessCan } from './data.js';
import type { DefinitionOutlet } from './design-outlet.js';

/**
 * "Sơ đồ" (`diagram`): the state diagram of a type in a drawer over its page (docs/design/vong-2-danh-so-quy-trinh.md).
 * It is something to read, not to edit, so it is no longer a block of the page; a state or step that carries a
 * parameter still opens the parameters drawer.
 */
export default function ProcessDiagramDrawer(): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { detail, closeTo } = useOutletContext<DefinitionOutlet>();
  const canConfigure = useProcessCan('parameters');
  const description = detail.diagram.description;
  const configuration = useMemo(
    () =>
      canConfigure && description.parameterConfiguration?.groups.length
        ? {
            label: (target: { readonly kind: string; readonly name: string }) =>
              t('process.admin.definition.configure', {
                name:
                  target.kind === 'state'
                    ? t(
                        description.stateInfo.find(
                          (state) => state.name === target.name,
                        )?.title ?? target.name,
                      )
                    : t(
                        description.transitions.find(
                          (item) => item.name === target.name,
                        )?.title ?? target.name,
                      ),
              }),
            canConfigure: () => true,
            onConfigure: (selection: {
              readonly groups: readonly {
                readonly fields: Readonly<Record<string, unknown>>;
              }[];
            }) => {
              const fields = selection.groups.flatMap((group) =>
                Object.keys(group.fields),
              );
              void navigate({
                pathname: `${closeTo.pathname}/parameters`,
                search: fields.length
                  ? `?focus=${encodeURIComponent(fields.join(','))}`
                  : '',
              });
            },
          }
        : undefined,
    [canConfigure, closeTo.pathname, description, navigate, t],
  );
  return (
    <RouteDrawer
      title={t('quyTrinh5.blocks.diagram')}
      closeTo={closeTo}
      resizeKey='process.diagram'
    >
      <div className='mx-auto w-full max-w-lg min-w-0'>
        <LifecycleDiagram
          // Text never shrinks below its normal size: on a narrow screen the drawing is wider than its frame and is panned.
          initialMinZoom={1}
          description={description}
          presentation='process'
          ariaLabel={t('process.admin.definition.diagram')}
          stateKind={(state) => STATE_KIND[state.name] ?? 'work'}
          stateLabel={(state) => t(state.title, { defaultValue: state.name })}
          transitionLabel={(transition) =>
            t(transition.title, { defaultValue: transition.name })
          }
          configuration={configuration}
        />
      </div>
    </RouteDrawer>
  );
}
