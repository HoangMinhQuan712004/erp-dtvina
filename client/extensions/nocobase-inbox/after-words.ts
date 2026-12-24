import type { DocumentRoad } from '#components/approval/road-model';

/** "Việc … về …": where the work goes once the document is approved, for the toast of a decision. */
export function afterWords(
  found: DocumentRoad | undefined,
  t: (key: string, values?: Record<string, unknown>) => string,
  language: string,
): string | undefined {
  return (
    (found?.pending ?? [])
      .flatMap((next) =>
        next.unit
          ? [
              t('inboxPage.decide.sentOn', {
                work: t(next.title).toLocaleLowerCase(language),
                unit: next.unit.title,
              }),
            ]
          : [],
      )
      .join(', ') || undefined
  );
}

/** Work goes on only when no level of the running round stands above this one. */
export const lastLevel = (
  road: DocumentRoad | undefined,
  index: number,
): boolean =>
  !road?.rounds
    .find((round) => round.status === 'running')
    ?.levels.some(
      (level) =>
        level.index > index &&
        level.status !== 'passed' &&
        level.status !== 'carried' &&
        level.status !== 'skipped',
    );
