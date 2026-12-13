import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `userLoginStates.passwordChangedAt`: when this account's password last changed, so the profile can say "Đổi 12 ngày
 * trước" (Người dùng, hồ sơ, hàng Mật khẩu). It is written each time the password changes: by its owner (change, reset
 * or set through the Authentication endpoints) or by an administrator (creating the account, resetting the password).
 * Accounts whose password changed before this column existed stay null; the page then says no change was recorded and
 * never guesses a date. A row that holds this date is kept, so it is no longer deleted when its counters clear.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612131200_user_password_changed_at',
  async up({ builder }) {
    await builder.alterCollection('userLoginStates', (c) => {
      c.datetimeTz('passwordChangedAt').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('userLoginStates', (c) => {
      c.dropFields('passwordChangedAt');
    });
  },
});

export default migration;
