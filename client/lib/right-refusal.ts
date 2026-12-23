/**
 * "Nobody gives a right they do not hold" (server/permissions/escalation.ts): the server says which right is missing,
 * and here it becomes words in the reader's language, on every screen at once. The answer's message is replaced and a
 * toast says it, so a screen with only a generic refusal still tells what is missing and who can.
 */

/** Set by the service provider: the words for one refusal, shown as they are returned. */
export const rightRefusal: {
  show?: (missing: Readonly<Record<string, string>>) => string;
} = {};

/** The words of a refusal the server names a missing right for. */
export function rightRefusalWords(
  t: (key: string, options?: Record<string, unknown>) => string,
  missing: Readonly<Record<string, string>>,
): string {
  const { missingItem, missingTitle, missingLevel } = missing;
  if (missingLevel === 'administrator') return t('rightRefusal.administrator');
  const name = missingItem
    ? t(`shortForms.rolePage.system.item.${missingItem}`)
    : missingTitle
      ? t(missingTitle)
      : '';
  return name
    ? t('rightRefusal.named', {
        right: `${name}: ${t(`rightRefusal.level.${missingLevel}`)}`,
      })
    : t('rightRefusal.unnamed');
}

export function installRightRefusal(): void {
  const base = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await base(input, init);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    if (response.status !== 403 || method === 'GET') return response;
    const body = (await response
      .clone()
      .json()
      .catch(() => undefined)) as
      | {
          error?: {
            reason?: string;
            message?: string;
            metadata?: Record<string, string>;
          };
        }
      | undefined;
    const error = body?.error;
    if (error?.reason !== 'ROLE_PROTECTED' || !error.metadata?.missingLevel)
      return response;
    const message = rightRefusal.show?.(error.metadata);
    if (!message) return response;
    error.message = message;
    return new Response(JSON.stringify(body), {
      status: response.status,
      headers: response.headers,
    });
  };
}
