import { useTranslation } from '@nocobase/i18n/client';

import { textOf, type Scenario, type SourceLabel } from './model.js';

export interface NotificationHistoryOutlet {
  readonly scenarios: ReadonlyMap<string, Scenario>;
  /** Reads the list again after a delivery was sent again. */
  readonly reload: () => void;
}

/** A moment as a date and time in the person's language. */
export function useDateTime(): (value: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
  return (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : format.format(date);
  };
}

/** The words for what a log is about: the kind's name, "Test" with what was tried, or an older row's group. */
export function useSourceText(): (label: SourceLabel) => string {
  const { t } = useTranslation();
  return (label) => {
    if (label.kind === 'scenario') return textOf(t, label.scenario.name);
    if (label.kind === 'group')
      return t(`notificationSettings.group.${label.group}`);
    if (label.kind === 'raw') return label.value;
    const what = label.scenario
      ? textOf(t, label.scenario.name)
      : label.channel
        ? t(`notificationSettings.channel.${label.channel}`)
        : t('notificationSettings.history.testUnknown');
    return t('notificationSettings.history.test', { what });
  };
}
