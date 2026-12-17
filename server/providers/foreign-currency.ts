import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { unlessOff } from '../features/jobs.js';
import {
  ExchangeGainLossService,
  exchangeGainLossServiceToken,
} from '../accounting/exchange-gain-loss.js';
import { loadSystemPrecision } from '../settings/erp-settings.js';
import { loadCurrencyPrecisions } from '../accounting/fx.js';
import {
  currencyExchangeRules,
  currencyRules,
} from '../accounting/fx-rules.js';
import { CURRENCY, CURRENCY_EXCHANGE } from '../accounting/fx-types.js';
import { postingServiceToken } from '../accounting/posting.js';
import { PAYMENT_TYPE } from '../accounting/payment-types.js';
import { documentServiceToken } from '../documents/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  RevaluationService,
  exchangeRateRevaluationRules,
  revaluationOnStep,
  revaluationServiceToken,
} from '../accounting/revaluation.js';
import {
  bankGuaranteeOnStep,
  bankGuaranteeRules,
} from '../accounting/bank-guarantee.js';
import {
  BANK_GUARANTEE,
  EXCHANGE_RATE_REVALUATION,
  createBankGuaranteeType,
  createExchangeRateRevaluationType,
} from '../accounting/fx-types.js';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { runAutoRevaluation } from '../accounting/revaluation-auto.js';
import { runVietcombankFetch } from '../accounting/fx-vcb.js';
import {
  NUMBERING_TIME_ZONE,
  numberingServiceToken,
} from '../numbering/service.js';
import { loggingToken } from '@nocobase/app-server/logging';

/**
 * Registers the foreign currency part (B17, docs/design/accounting-fields/gd3-ngoai-te.md): the rules of the currency and the exchange rate
 * catalogs (declared by the accounting provider, because invoices and journal entries name the finance book), the exchange gain or loss
 * journal that follows a payment, and the cancelling of it. It comes after the payments provider: it reads their documents.
 */
export default class ForeignCurrencyProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/foreign-currency';
  private readonly releases: (() => void)[] = [];
  private revalueJob: ScheduleExecutor | undefined;
  private rateJob: ScheduleExecutor | undefined;

  override register(): void {
    const container = this.app.container;
    const callerFor = (userId: string) => this.callerFor(userId);
    container.singleton(
      revaluationServiceToken,
      () =>
        new RevaluationService({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
        }),
    );
    container.singleton(exchangeGainLossServiceToken, () => {
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('accounting-fx')
        : undefined;
      return new ExchangeGainLossService({
        database: () => container.resolve(databaseManagerToken).connection(),
        documents: () => container.resolve(documentServiceToken),
        callerFor,
        ...(logger
          ? {
              logger: {
                warn: (bindings, message) => logger.warn(bindings, message),
              },
            }
          : {}),
      });
    });
  }

  private callerFor(userId: string) {
    const container = this.app.container;
    return userId && container.has(authorizationToken)
      ? {
          authz: container
            .resolve(authorizationToken)
            .for({ principal: { type: 'user' as const, id: userId } }),
          userId,
        }
      : undefined;
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const documents = container.resolve(documentServiceToken);
    const posting = container.resolve(postingServiceToken);
    const registry = container.resolve(documentRegistryToken);
    const gainLoss = () => container.resolve(exchangeGainLossServiceToken);
    this.releases.push(
      registry.add(createExchangeRateRevaluationType(revaluationOnStep)),
      registry.add(createBankGuaranteeType(bankGuaranteeOnStep)),
      documents.useRules(
        EXCHANGE_RATE_REVALUATION,
        exchangeRateRevaluationRules(),
      ),
      documents.useRules(BANK_GUARANTEE, bankGuaranteeRules()),
      documents.useRules(CURRENCY, currencyRules()),
      documents.useRules(CURRENCY_EXCHANGE, currencyExchangeRules()),
      // `make_exchange_gain_loss_journal` (payment_entry.py:1521, called by `make_gl_entries` in the approval): the journals are made and
      // approved in the voucher's own transaction, so a journal that cannot be made fails the approval and nothing stays.
      posting.usePostListener(async (tx, voucher) => {
        if (voucher.type !== PAYMENT_TYPE) return;
        await documents.join(tx, () =>
          gainLoss().bookForPayment(voucher.id, voucher.actorId),
        );
      }),
      // `cancel_exchange_gain_loss_journal` (payment_entry.py:1519, in `make_gl_entries(cancel=1)`): the journals of a cancelled voucher
      // are cancelled in the cancellation's transaction.
      posting.useCancelListener(async (tx, voucher) => {
        if (
          ![
            'paymentEntry',
            'salesInvoice',
            'purchaseInvoice',
            'journalEntry',
          ].includes(voucher.type)
        )
          return;
        await documents.join(tx, () =>
          gainLoss().cancelFor(voucher, voucher.actorId ?? ''),
        );
      }),
    );
    // The digits of every currency of the catalog (`precisionOf` reads them); a table that is not there yet leaves the built-in ones.
    await loadCurrencyPrecisions(
      container.resolve(databaseManagerToken).connection(),
    ).catch(() => undefined);
    // The digits and the rounding the books read are System Settings' (server/settings/erp-settings.ts).
    await loadSystemPrecision(
      container.resolve(databaseManagerToken).connection(),
    ).catch(() => undefined);
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const executor = container.resolve(jobExecutorServiceToken);
    // B17 3: `auto_create_exchange_rate_revaluation_daily/weekly/monthly` (hooks.py:566, 577, 582). The tick is hourly so that a run
    // that failed or was missed is taken again the same day; the claim row makes each day's run happen once across processes.
    this.revalueJob = executor.getScheduleExecutor(
      'erp2.accounting-fx-revalue',
    );
    await this.revalueJob.addJob({
      name: 'revalue',
      options: { cron: '20 * * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: unlessOff(this.app.container, 'revaluation', async () => {
        await runAutoRevaluation({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          revaluation: () => container.resolve(revaluationServiceToken),
          callerFor: (userId) => this.callerFor(userId),
        });
      }),
    });
    await this.revalueJob.setup();
    // Vietcombank rates (docs/design/ngoai-te.md, decision 6). Not under the Kế toán switch: purchasing in a foreign currency
    // needs rates with it off; it stops with foreign currencies themselves. Every process may run it: a claim row and the
    // unique rate name keep it single.
    this.rateJob = executor.getScheduleExecutor('erp2.accounting-fx-vcb');
    await this.rateJob.addJob({
      name: 'fetch',
      options: { cron: '30 8-23 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: unlessOff(this.app.container, 'fxRates', async () => {
        const logger = container.has(loggingToken)
          ? container.resolve(loggingToken).getLogger('accounting-fx')
          : undefined;
        await runVietcombankFetch({
          database: () => container.resolve(databaseManagerToken).connection(),
          type: container
            .resolve(documentRegistryToken)
            .get(CURRENCY_EXCHANGE)!,
          ...(container.has(numberingServiceToken)
            ? { numbering: container.resolve(numberingServiceToken) }
            : {}),
          warn: (message) => logger?.warn({}, message),
        });
      }),
    });
    await this.rateJob.setup();
  }

  override async shutdown(): Promise<void> {
    await this.rateJob?.shutdown();
    await this.revalueJob?.shutdown();
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
