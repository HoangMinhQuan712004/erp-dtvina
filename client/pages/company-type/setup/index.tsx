import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';

import { forgetAccountingFramework } from '#hooks/use-accounting-framework';
import { useFeatureOff, useFeatures } from '#lib/features';
import type { Industry } from '../../../../server/company-type/presets.js';

import { SETUP_PATH, type SetupStatus } from '../../home/use-setup.js';
import { CompanyStep } from './company-step.js';
import { IndustryStep } from './industry-step.js';
import { LoadingStep, type PartView } from './loading-step.js';
import {
  choicesOf,
  emptyDraft,
  type Availability,
  readScale,
  scaleDone,
  toBody,
  todayText,
  type Draft,
} from './model.js';
import { ScaleStep } from './scale-step.js';

type Step = 'industry' | 'scale' | 'company' | 'loading';

/**
 * The first setup of a company, in three steps and then the loading of what they chose (docs/design/loai-cong-ty.md, "Luồng thiết lập";
 * docs/design/mockups/loai-cong-ty/thiet-lap.html). It stands in for the form that was on the home page and covers the shell:
 * the page shows it while nothing is declared, and again while a setup that stopped half way is waiting for "Nạp tiếp".
 */
export function CompanySetup({
  status,
  onDone,
}: {
  readonly status: SetupStatus;
  readonly onDone: (status: SetupStatus) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const features = useFeatures();
  // "Chốt giá theo kỳ" off: the preset offers no method that waits for the close of a period.
  const closingOn = !useFeatureOff('periodValuation');
  // What this installation does not have: not asked, not listed, not sent (docs/design/tat-phan-he.md).
  const booksHidden = useFeatureOff('accounting');
  const foreignOff = useFeatureOff('foreignCurrency');
  const taxGroupsOff = useFeatureOff('salesTaxLocations');
  const fixedAssetsOff = useFeatureOff('fixedAssets');
  const available = useMemo<Availability>(
    () => ({
      booksHidden,
      foreignOff,
      taxGroupsOff,
      off: new Set([
        ...(booksHidden ? ['accounting'] : []),
        ...(foreignOff ? ['foreignCurrency'] : []),
        ...(fixedAssetsOff ? ['fixedAssets'] : []),
      ]),
    }),
    [booksHidden, foreignOff, taxGroupsOff, fixedAssetsOff],
  );
  const resumed = status.setup?.state === 'pending';
  const [step, setStep] = useState<Step>(resumed ? 'loading' : 'industry');
  const [draft, setDraft] = useState<Draft>(() => ({
    ...emptyDraft(),
    companyName: status.company.name,
    taxId: status.company.taxId ?? '',
  }));
  const [progress, setProgress] = useState<readonly PartView[]>(
    status.setup?.parts ?? [],
  );
  const [regime, setRegime] = useState<string | null>(
    status.setup?.regime ?? null,
  );
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const today = useMemo(() => todayText(), []);
  const result = useMemo(() => readScale(draft, today), [draft, today]);
  const patch = (next: Partial<Draft>): void =>
    setDraft((held) => ({ ...held, ...next }));

  // While the request runs, the status says which parts are done: the checklist follows it.
  useEffect(() => {
    if (!sending) return undefined;
    const timer = setInterval(() => {
      void api
        .request<{ data: SetupStatus }>({ path: SETUP_PATH })
        .then(({ data }) => {
          if (aliveRef.current && data.setup) setProgress(data.setup.parts);
        })
        .catch(() => undefined);
    }, 900);
    return () => clearInterval(timer);
  }, [api, sending]);

  /** Sends the answers (`body`), or `{ resume: true }` to go on with what is stored. */
  async function send(body: Record<string, unknown>): Promise<void> {
    if (submission.submitting) return;
    setFailure(undefined);
    setNotice(undefined);
    setSending(true);
    setStep('loading');
    try {
      const answer = await submission.run(body, (key, signal, input) =>
        api.request<{ data: SetupStatus }>({
          path: SETUP_PATH,
          method: 'POST',
          json: input,
          headers: { 'Idempotency-Key': key },
          signal,
        }),
      );
      if (!answer || !aliveRef.current) return;
      const data = answer.data;
      setProgress(data.setup?.parts ?? []);
      setRegime(data.setup?.regime ?? null);
      if (data.setup?.busy) setNotice(t('companySetup.loading.busy'));
      if (data.setup?.state === 'applied') {
        // The menu follows the modules just switched on, and shows the statements of the regime just chosen.
        forgetAccountingFramework(api);
        await features.reload();
        onDone(data);
      }
    } catch (error) {
      if (!aliveRef.current) return;
      const { reason, status: code } = (error ?? {}) as {
        reason?: string;
        status?: number;
      };
      if (code) submission.acknowledgeOutcome('not-committed');
      const refused = code !== undefined && code >= 400 && code < 500;
      if (body.resume === true || !refused) {
        // Nothing came back, the server failed, or the stored setup could not go on: the loading screen stays, with its button.
        setNotice(t('companySetup.loading.connection'));
        return;
      }
      // The answers were refused: back to the last step, with the reason.
      setStep('company');
      setFailure(
        t(`companySetup.errors.${reason ?? 'failed'}`, {
          defaultValue: t('companySetup.errors.failed'),
        }),
      );
    } finally {
      if (aliveRef.current) setSending(false);
    }
  }

  if (step === 'loading')
    return (
      <LoadingStep
        parts={progress}
        sending={sending}
        regime={booksHidden ? null : regime}
        booksHidden={booksHidden}
        notice={notice}
        onRetry={() => void send({ resume: true })}
        // The way out of a setup that stopped on one of the answers: back to the last step with them still there (or to the first
        // when the page was opened again and they are gone). What was already loaded is kept, the choices are written again.
        onEdit={() => {
          setNotice(undefined);
          setFailure(undefined);
          setStep(draft.industries.length ? 'company' : 'industry');
        }}
      />
    );
  if (step === 'industry' || !draft.industries.length)
    return (
      <IndustryStep
        draft={draft}
        onChange={(industries: readonly Industry[]) =>
          // Another set of industries may be another revenue ceiling: the answers that depend on it are asked again.
          patch({ industries, primary: null, revenue: null, capitalOver3: null })
        }
        onNext={() => setStep('scale')}
      />
    );
  if (step === 'scale' || !result || !scaleDone(result))
    return (
      <ScaleStep
        draft={draft}
        result={result}
        booksHidden={booksHidden}
        onChange={patch}
        onBack={() => setStep('industry')}
        onNext={() => setStep('company')}
      />
    );
  const choices = choicesOf(draft, result, closingOn, available);
  return (
    <CompanyStep
      draft={draft}
      result={result}
      choices={choices}
      available={available}
      busy={sending}
      failure={failure}
      onChange={patch}
      onBack={() => setStep('scale')}
      onFinish={() => void send(toBody(draft, result, choices))}
    />
  );
}
