import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { RowActions, type RowAction } from '#components/row-actions';
import { recordPath } from '#components/record-page/model';
import { announceDataChange } from '#hooks/use-data-changes';
import { usePageSearch } from '#hooks/use-page-search';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import type { CatalogConfig } from '../config.js';
import { subjectOf, useCatalogActions, useCatalogPermissions } from '../actions.js';
import { useCatalogLinks } from '../links.js';
import type { CatalogPlace } from '../modules.js';
import { useCatalogNoun } from '../noun.js';
import { MoveDialog } from './move-dialog.js';
import type { TreeItem } from './model.js';

/** The moves a row's menu makes with a record's parent or group flag, and the screens they need. */
export function useTreeActions(
  place: CatalogPlace,
  config: CatalogConfig & { readonly tree: NonNullable<CatalogConfig['tree']> },
): {
  readonly menu: (item: TreeItem) => ReactElement | null;
  readonly dialogs: ReactElement;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const search = usePageSearch();
  const noun = useCatalogNoun();
  const links = useCatalogLinks(place.module);
  const permissions = useCatalogPermissions(place.key);
  const actions = useCatalogActions(place);
  const listPath = links.listPath(config.key) ?? '';
  const [moving, setMoving] = useState<TreeItem>();
  const type = config.key;

  /** Writes one field of a record and says so; the server's refusal is a sentence of the translated errors. */
  const write = useCallback(
    async (
      item: TreeItem,
      body: Record<string, unknown>,
      done: string,
    ): Promise<boolean> => {
      const path = recordPath(type, item.id);
      try {
        const saved = await submission.run({ path, body }, (key, signal) =>
          api
            .request({
              path,
              method: 'PATCH',
              // A move in the tree beside an open form of the same record.
              json: { ...body, mark: 'keep' },
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
        );
        if (!saved) return false;
      } catch (error) {
        settleSubmission(submission, error);
        const reason = (error as { reason?: string } | null)?.reason;
        toaster.show({
          type: 'error',
          title: isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${reason}`, { ...refusalData(error),
                defaultValue: t('catalogs.tree.actionFailed'),
              }),
        });
        // The outcome may be unknown: the tree reads again.
        announceDataChange({ scopes: [`documents/${type}`] });
        return false;
      }
      announceDataChange({ scopes: [`documents/${type}`] });
      toaster.show({ type: 'success', title: t(done, { name: item.name }) });
      return true;
    },
    [api, submission, toaster, t, type],
  );

  const menu = useCallback(
    (item: TreeItem): ReactElement | null => {
      const subject = subjectOf({
        id: item.id,
        code: item.code ?? '',
        name: item.name,
        active: item.active,
      });
      const label = item.number ? `${item.number} ${item.name}` : item.name;
      const record = {
        pathname: `${listPath}/${encodeURIComponent(item.id)}`,
        search,
      };
      const root = item.parentId === null;
      const actionsList: (RowAction | false)[] = [
        permissions.create &&
          item.isGroup && {
            key: 'addChild',
            label: t('catalogs.tree.addChild'),
            render: (
              <Link
                to={{
                  pathname: `${listPath}/new`,
                  search: `${search ? `${search}&` : '?'}under=${encodeURIComponent(item.id)}`,
                }}
              />
            ),
          },
        {
          key: 'open',
          label: permissions.update ? t('catalogs.tree.edit') : t('catalogs.common.open'),
          render: <Link to={record} />,
        },
        permissions.update &&
          !root && {
            key: 'move',
            label: t('catalogs.tree.move'),
            onClick: () => setMoving(item),
          },
        permissions.update &&
          !root && {
            key: 'group',
            label: t(
              item.isGroup ? 'catalogs.tree.toLeaf' : 'catalogs.tree.toGroup',
            ),
            onClick: () =>
              void write(
                item,
                { isGroup: !item.isGroup },
                item.isGroup
                  ? 'catalogs.tree.convertedLeaf'
                  : 'catalogs.tree.convertedGroup',
              ),
          },
        permissions.disable && {
          key: 'active',
          label: t(
            item.active
              ? 'catalogs.common.deactivate'
              : 'catalogs.common.reactivate',
          ),
          onClick: () => void actions.setActive(subject, !item.active),
        },
        permissions.delete &&
          !root && {
            key: 'delete',
            label: t('docs.actions.delete'),
            destructive: true,
            onClick: () => actions.askDelete(subject),
          },
      ];
      return (
        <RowActions
          label={t('catalogs.common.actionsFor', { code: label })}
          actions={actionsList}
        />
      );
    },
    [t, listPath, search, permissions, actions, write],
  );

  const dialogs = (
    <>
      {moving ? (
        <MoveDialog
          key={moving.id}
          config={config}
          item={moving}
          noun={noun(config.key)}
          onClose={() => setMoving(undefined)}
          onMove={async (parent) => {
            const moved = await write(
              moving,
              { [config.tree.parent]: parent },
              'catalogs.tree.moved',
            );
            if (moved) setMoving(undefined);
            return moved;
          }}
        />
      ) : null}
      {actions.dialog}
    </>
  );
  return { menu, dialogs };
}
