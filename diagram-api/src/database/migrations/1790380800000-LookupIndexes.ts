import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Finding what a user can open, and what a folder holds, scanned whole tables. */
export class LookupIndexes1790380800000 implements MigrationInterface {
  name = 'LookupIndexes1790380800000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX idx_folder_members_user ON folder_members(user_id)',
    );
    await queryRunner.query(
      'CREATE INDEX idx_diagram_members_user ON diagram_members(user_id)',
    );
    await queryRunner.query(
      'CREATE INDEX idx_diagrams_folder ON diagrams(folder_id)',
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_diagrams_folder');
    await queryRunner.query('DROP INDEX idx_diagram_members_user');
    await queryRunner.query('DROP INDEX idx_folder_members_user');
  }
}
