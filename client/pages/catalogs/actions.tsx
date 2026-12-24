import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { recordPath } from '#components/record-page/model';
import { announceDataChange } from '#hooks/use-data-changes';
import { markRecordGone } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import { useDocumentCan } from '../../routing/document-view-access.js';
import { canDisableCatalog, type CatalogKey } from './config.js';
import { DeleteDialog } from './delete-dialog.js';
import { useCatalogLinks } from './links.js';
import type { CatalogPlace } from './modules.js';

/** How long "Hoàn tác" stays on screen after a record is turned off. */
const UNDO_MS = 8000;

/** The record an action is about. */
export interface CatalogSubject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
}

export function subjectOf(
  record: Readonly<Record<string, unknown>> & { readonly id: string },
): CatalogSubject {
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return {
    id: record.id,
    code: text(record.code),
    name: text(record.name),
    active: record.active !== false,
  };
}

/** What the viewer's roles let them do with a catalog's records; a hidden action is one they may never take. */
export function useCatalogPermissions(key: CatalogKey): {
  readonly create: boolean;
  readonly update: boolean;
  readonly delete: boolean;
  readonly duplicate: boolean;
  /** "Ngừng dùng" and "Dùng lại": update, and only a catalog whose ERPNext doctype has a disabled box. */
  readonly disable: boolean;
} {
  // Not `useCan`: its snapshot leaves out actions granted only with a condition (record scope "Cá nhân"), which hid
  // Sửa, Xoá and Nhân bản from those people. `useDocumentCan` also asks the server's list; a record's own drawer
  // follows its bundle's `permissions` instead.
  const create = useDocumentCan(key, 'create');
  const update = useDocumentCan(key, 'update');
  const remove = useDocumentCan(key, 'delete');
  const duplicate = useDocumentCan(key, 'duplicate');
  return {
    create: create.can,
    update: update.can,
    disable: update.can && canDisableCatalog(key),
    delete: remove.can,
    duplicate: duplicate.can && create.can,
  };
}

export interface CatalogActions {
  /** Takes a record out of use, or brings it back; both can be undone, so neither asks. */
  readonly setActive: (
    subject: CatalogSubject,
    active: boolean,
  ) => Promise<void>;
  /** Copies a record and opens the copy. */
  readonly duplicate: (subject: CatalogSubject) => Promise<void>;
  /** Opens "Xoá". */
  readonly askDelete: (subject: CatalogSubject) => void;
  /** The delete dialog; render it once. */
  readonly dialog: ReactElement | null;
}

/**
 * Ngừng dùng, Dùng lại, Nhân bản and Xoá of one catalog (docs/design/catalogs.md, "Ngừng dùng, dùng lại, xoá"), the
 * same from a row's menu and from the record's drawer. `onDeleted` closes whatever shows the deleted record; the
 * lists are told after it resolves.
 */
export function useCatalogActions(
  place: CatalogPlace,
  { onDeleted }: { readonly onDeleted?: () => void | Promise<void> } = {},
): CatalogActions {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const links = useCatalogLinks(place.module);
  const permissions = useCatalogPermissions(place.key);
  const type = place.key;

  const failure = useCallback(
    (error: unknown, fallback: string) => {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : reason
            ? t(`docs.errors.${reason}`, {
                ...refusalData(error),
                defaultValue: t(fallback),
              })
            : t(fallback),
      });
    },
    [toaster, t],
  );

  const setActive = useCallback(
    async function change(
      subject: CatalogSubject,
      active: boolean,
    ): Promise<void> {
      try {
        await api.request({
          path: `${recordPath(type, subject.id)}/active`,
          method: 'PUT',
          json: { active },
        });
      } catch (error) {
        failure(error, 'catalogs.common.activeFailed');
        // The outcome may be unknown: read the server again.
        announceDataChange({ scopes: [`documents/${type}`] });
        return;
      }
      announceDataChange({ scopes: [`documents/${type}`] });
      toaster.show({
        type: 'success',
        title: t(
          active
            ? 'catalogs.common.reactivated'
            : 'catalogs.common.deactivated',
          { code: subject.code },
        ),
        ...(active
          ? {}
          : {
              // Eight seconds to take it back (docs/design/accounting-ui.md, "Làm lại 4", "Ngừng dùng").
              duration: UNDO_MS,
              action: {
                label: t('catalogs.common.undo'),
                onClick: () => void change({ ...subject, active: false }, true),
              },
            }),
      });
    },
    [api, type, toaster, t, failure],
  );

  const copySubmission = useSubmission();
  const listPath = links.listPath(type);
  const duplicate = useCallback(
    async (subject: CatalogSubject): Promise<void> => {
      try {
        const path = `${recordPath(type, subject.id)}/duplicate`;
        const copied = await copySubmission.run({ path }, (key, signal) =>
          api
            .request<{ data: { id: string } }>({
              path,
              method: 'POST',
              json: {},
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data),
        );
        if (!copied) return;
        announceDataChange({ scopes: [`documents/${type}`] });
        toaster.show({ type: 'success', title: t('recordPage.duplicated') });
        if (listPath)
          void navigate({
            pathname: `${listPath}/${encodeURIComponent(copied.id)}`,
            search,
          });
      } catch (error) {
        settleSubmission(copySubmission, error);
        failure(error, 'recordPage.duplicateFailed');
      }
    },
    [
      api,
      type,
      copySubmission,
      toaster,
      t,
      listPath,
      navigate,
      search,
      failure,
    ],
  );

  const [asked, setAsked] = useState<CatalogSubject>();
  // Numbers each opening, so a dialog opened again starts with the safe choice.
  const [opening, setOpening] = useState(0);
  const askDelete = useCallback((subject: CatalogSubject) => {
    setOpening((count) => count + 1);
    setAsked(subject);
  }, []);

  const dialog = asked ? (
    <DeleteDialog
      key={opening}
      place={place}
      subject={asked}
      canDeactivate={asked.active && permissions.disable}
      onClose={() => setAsked(undefined)}
      onDeactivate={async () => {
        await setActive(asked, false);
        setAsked(undefined);
      }}
      onDeleted={async () => {
        const subject = asked;
        setAsked(undefined);
        // Its drawer is still on screen while it closes: nothing is read of a record that is gone.
        markRecordGone(recordPath(type, subject.id));
        await onDeleted?.();
        announceDataChange({ scopes: [`documents/${type}`] });
        toaster.show({
          type: 'success',
          title: t('catalogs.common.deleted', { code: subject.code }),
        });
      }}
      onFailed={(error) => failure(error, 'recordPage.deleteFailed')}
    />
  ) : null;

  return { setActive, duplicate, askDelete, dialog };
}
