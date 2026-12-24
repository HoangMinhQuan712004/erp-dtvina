import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { refusalData } from '#lib/refusal-metadata';

/** The address parameter of a create form that opens as Frappe's Amend: `?amend=<id of the cancelled document>`. */
export const AMEND_PARAM = 'amend';

/**
 * What the form of Sửa đổi opens with: Frappe's `amend_doc` (`form.js`) opens a new form that copies the cancelled document and saves
 * nothing; the amendment exists only when the form is saved, and closing the form leaves nothing behind.
 */
export interface AmendDraft {
  /** The cancelled document's id: what the save sends as `amendedFrom`. */
  readonly id: string;
  /** The cancelled document's number. */
  readonly from: string;
  /** The name the amendment takes when saved (the same with `-1`). */
  readonly name: string;
  /** Its values, and its lines as rows of values by line key, in the shape `draftOf` reads. */
  readonly record: Record<string, unknown>;
}

interface Served {
  readonly values: Record<string, unknown>;
  readonly lines: Record<string, readonly { values: Record<string, unknown> }[]>;
  readonly amendedFrom: { readonly id: string; readonly number: string };
  readonly number: string;
}

/**
 * Reads `?amend=<id>` of a create form and asks the server for the copy. `pending` is true while the form must wait for it
 * (the form then draws its blank state, not a flash of an empty one); a refused read says why with a message and leaves the form blank.
 */
export function useAmendDraft(type: string): {
  readonly id: string | null;
  readonly pending: boolean;
  readonly draft?: AmendDraft;
} {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const id = params.get(AMEND_PARAM);
  const [found, setFound] = useState<{
    readonly id: string;
    readonly draft?: AmendDraft;
  }>();
  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    void api
      .request<{ data: Served }>({
        path: `documents/${type}/records/${encodeURIComponent(id)}/amendDraft`,
      })
      .then(({ data }) => {
        if (!live) return;
        setFound({
          id,
          draft: {
            id: data.amendedFrom.id,
            from: data.amendedFrom.number,
            name: data.number,
            record: {
              ...data.values,
              lines: Object.fromEntries(
                Object.entries(data.lines).map(([key, rows]) => [
                  key,
                  rows.map((row) => row.values),
                ]),
              ),
            },
          },
        });
      })
      .catch((error: unknown) => {
        if (!live) return;
        const reason = (error as { reason?: string } | null)?.reason;
        toaster.show({
          type: 'error',
          title: reason
            ? t(`docs.errors.${reason}`, { ...refusalData(error),
                defaultValue: t('recordPage.amendFailed'),
              })
            : t('recordPage.amendFailed'),
        });
        setFound({ id });
      });
    return () => {
      live = false;
    };
  }, [api, id, t, toaster, type]);
  return {
    id,
    pending: Boolean(id) && found?.id !== id,
    draft: id && found?.id === id ? found.draft : undefined,
  };
}
