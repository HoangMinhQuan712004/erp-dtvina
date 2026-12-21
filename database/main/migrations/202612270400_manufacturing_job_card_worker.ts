import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Của tôi" of the job card list (mock cong-doan.html): the card keeps the person who last wrote a run on it, so the list can show a
 * worker the cards he has run. ERPNext has no such field (the Job Card lists show every card); the shop floor list needs it because a
 * worker opens it on a phone for his own work. Written by the server whenever the time logs are written by a person, never typed.
 *
 * Self-contained; `down` drops the column.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612270400_manufacturing_job_card_worker',
  async up({ builder }) {
    await builder.alterCollection('jobCards', (c) => {
      c.string('lastWorkerId', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('jobCards', (c) => {
      c.dropFields('lastWorkerId');
    });
  },
});

export default migration;
