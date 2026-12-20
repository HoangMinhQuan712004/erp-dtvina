import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Loại công ty, đợt 6 (docs/design/loai-cong-ty-plan.md): what "Nạp tiếp" needs to carry on after a failure or a reload.
 *
 * - `plan`: the setup the person confirmed (company name, tax code, address, first day, the choices of step 3 and the parts that
 *   are on), JSON. Kept while the parts are applied so another administrator, or the same one after a reload, continues the same
 *   setup. It is not a second copy of anything the books keep: once `appliedAt` is set it is no longer read.
 * - `claimedUntil`: the lease of the request that is applying the parts. A second request while it runs answers the progress
 *   instead of applying the parts again; a request that died leaves a lease that runs out.
 * - `failure`: the part that stopped the last attempt and why, JSON; cleared by the next attempt.
 *
 * All three are null on a row that exists already (an installation that declared its company before this release).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612230400_company_type_setup_plan',
  async up({ builder }) {
    await builder.alterCollection('companyTypes', (c) => {
      c.text('plan').nullable();
      c.datetimeTz('claimedUntil').nullable();
      c.text('failure').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('companyTypes', (c) => {
      c.dropFields('failure', 'claimedUntil', 'plan');
    });
  },
});

export default migration;
