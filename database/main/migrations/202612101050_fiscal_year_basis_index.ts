import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Chỉ mục cho cột tình trạng báo cáo của năm tài chính (202612101000) và của vai trò dòng tiền trên tài khoản: cột lọc được của danh sách phải có chỉ mục (test documents-indexes).
 * Self-contained; `down` bỏ đúng chỉ mục này.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612101050_fiscal_year_basis_index',
  async up({ builder }) {
    await builder.alterCollection('fiscalYears', (c) => {
      c.index(['statementBasis'], { name: 'ix_fiscal_years_statement_basis' });
    });
    await builder.alterCollection('accounts', (c) => {
      c.index(['cashFlowRole'], { name: 'ix_accounts_cash_flow_role' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('fiscalYears', (c) => {
      c.dropIndex('ix_fiscal_years_statement_basis');
    });
    await builder.alterCollection('accounts', (c) => {
      c.dropIndex('ix_accounts_cash_flow_role');
    });
  },
});

export default migration;
