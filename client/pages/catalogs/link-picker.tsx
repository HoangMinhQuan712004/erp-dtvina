import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { lazy, Suspense, useMemo, useState, type ReactElement } from 'react';

import {
  CatalogPicker,
  type CatalogCreator,
  type CatalogOption,
  type CatalogPickerProps,
} from '#components/catalog-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import { useDocumentCan } from '../../routing/document-view-access.js';
import type { CatalogKey } from './config.js';
import { useCatalogConfig } from './visible-config.js';
import { useFeatureOff, useHiddenFields } from '#lib/features';
import { visibleDescription } from '#lib/visible-type';
import { useFormProblems } from './errors.js';
import { createBody, draftOf, needsMoreThanName } from './form-model.js';

// The add form is loaded when first needed; it also holds pickers of its own, so it must not be imported up front.
const QuickCreateDialog = lazy(() => import('./quick-create.js'));

/** A record of a catalog saved by `POST documents/:type/records`. */
interface Created {
  readonly id: string;
  readonly code: string;
}

export interface LinkPickerProps extends Omit<CatalogPickerProps, 'creator'> {
  /** The catalog this field chooses from, such as `itemGroup`. */
  readonly target: CatalogKey;
  /** No "Tạo ..." row: a tree's parent must be a group, which a name alone does not make. */
  readonly noCreate?: boolean;
}

/**
 * `CatalogPicker` for a field that links to a catalog (docs/design/catalogs.md, "Tạo ngay từ ô chọn"): where the viewer
 * may add records of that catalog, the list ends with "Tạo <tên> “<chữ đang gõ>”". A catalog that needs only a name is
 * made at once and chosen; one with other required fields (the item, the customer), and every tree catalog (a warehouse,
 * a group: where it hangs is part of it), opens its Add dialog over the form with the name filled in, and the record saved
 * there is chosen.
 */
export function LinkPicker({
  target,
  selected,
  onChange,
  noCreate = false,
  ...picker
}: LinkPickerProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const { can } = useDocumentCan(target, 'create');
  const { server: serverProblems } = useFormProblems(undefined);
  const hidden = useHiddenFields(target);
  const tree = Boolean(useCatalogConfig(target).tree);
  const shortEntry = useFeatureOff('fullEntry');
  // The short supplier form asks who to ring too: its dialog opens even with the name already typed.
  const shortSupplier = shortEntry && target === 'supplier';
  // A project of short forms keeps its two price lists: a picker adds no third one.
  const oneTable = shortEntry && target === 'priceList';
  const [dialog, setDialog] = useState<{
    readonly name: string;
    readonly description: DocumentTypeDescription;
  }>();
  // The record just made may not be in the page's own names yet.
  const [made, setMade] = useState<CatalogOption>();

  const creator = useMemo<CatalogCreator | undefined>(() => {
    if (!can || noCreate || oneTable) return undefined;
    return {
      create: async (name) => {
        let description: DocumentTypeDescription;
        try {
          description = visibleDescription(
            (
              await api.request<{ data: DocumentTypeDescription }>({
                path: `documents/${target}`,
              })
            ).data,
            hidden,
          );
        } catch (cause) {
          throw new Error(t('catalogs.common.createFailed'), { cause });
        }
        if (!name || tree || shortSupplier || needsMoreThanName(description)) {
          setDialog({ name, description });
          return undefined;
        }
        const draft = draftOf(description, undefined, { name });
        const path = `documents/${target}/records`;
        const body = createBody(description, draft);
        try {
          const record = await submission.run({ path, body }, (key, signal) =>
            api
              .request<{ data: Created }>({
                path,
                method: 'POST',
                json: body,
                headers: { 'Idempotency-Key': key },
                signal,
              })
              .then(({ data }) => data),
          );
          if (!record) return undefined;
          announceDataChange({ scopes: [`documents/${target}`] });
          toaster.show({
            type: 'success',
            title: t('catalogs.picker.created', { name }),
          });
          const option = {
            id: record.id,
            code: record.code,
            name,
            active: true,
          };
          setMade(option);
          return option;
        } catch (error) {
          settleSubmission(submission, error);
          const reason = (error as { reason?: string } | null)?.reason;
          const fields = Object.values(serverProblems(error, draft));
          throw new Error(
            fields[0] ??
              (isPendingSubmission(error)
                ? t(PENDING_SUBMISSION_MESSAGE)
                : t(`docs.errors.${reason}`, { ...refusalData(error),
                    defaultValue: t('catalogs.common.createFailed'),
                  })),
            { cause: error },
          );
        }
      },
    };
  }, [
    can,
    noCreate,
    oneTable,
    api,
    target,
    hidden,
    tree,
    shortSupplier,
    submission,
    toaster,
    t,
    serverProblems,
  ]);

  return (
    <>
      <CatalogPicker
        {...picker}
        selected={
          selected ??
          (made && made.id === picker.value
            ? { code: made.code, name: made.name, active: made.active }
            : undefined)
        }
        onChange={onChange}
        creator={creator}
      />
      {dialog ? (
        <Suspense fallback={null}>
          <QuickCreateDialog
            target={target}
            name={dialog.name}
            description={dialog.description}
            onClose={() => setDialog(undefined)}
            onCreated={(option) => {
              setMade(option);
              setDialog(undefined);
              onChange(option.id, option);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
