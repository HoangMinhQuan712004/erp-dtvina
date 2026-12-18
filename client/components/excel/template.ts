import type { ApiClient } from '@nocobase/app-client';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';

import { saveStream } from './model.js';

/**
 * The column titles of a type's workbooks, as the screen words them: fields, then `line.field` for each line table. A
 * choice also sends `<column>=<value>`, so a file says it in the reader's language instead of the code.
 */
export function importFieldTitles(
  description: DocumentTypeDescription,
  t: (key: string) => string,
): Record<string, string> {
  const result: Record<string, string> = {};
  const add = (key: string, field: DescribedField, title: string) => {
    result[key] = title;
    for (const option of field.options ?? [])
      result[`${key}=${option.value}`] = t(option.title);
  };
  for (const field of description.fields)
    add(field.name, field, t(field.title));
  for (const line of description.lines ?? [])
    for (const field of line.fields)
      add(
        `${line.key}.${field.name}`,
        field,
        `${t(line.title)}: ${t(field.title)}`,
      );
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
