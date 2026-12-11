import type { ApiClient } from '@nocobase/app-client';

import type { DocumentTypeDescription } from '#components/document-list';

import { saveStream } from './model.js';

/** The column titles of a type's workbooks, as the screen words them: fields, then `line.field` for each line table. */
export function importFieldTitles(
  description: DocumentTypeDescription,
  t: (key: string) => string,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const field of description.fields) result[field.name] = t(field.title);
  for (const line of description.lines ?? [])
    for (const field of line.fields)
      result[`${line.key}.${field.name}`] =
        `${t(line.title)}: ${t(field.title)}`;
  return result;
}

/** Downloads the import template of a type. Throws when the server refuses. */
export async function downloadImportTemplate(
  api: ApiClient,
  {
    type,
    title,
    titles,
    locale,
    suffix,
  }: {
    readonly type: string;
    readonly title: string;
    readonly titles: Readonly<Record<string, string>>;
    readonly locale: string;
    readonly suffix: string;
  },
): Promise<void> {
  await saveStream(
    await api.stream({
      path: `excel/types/${encodeURIComponent(type)}/template`,
      method: 'POST',
      json: { titles, typeTitle: title, locale },
    }),
    `${title || type}-${suffix}.xlsx`,
  );
}
