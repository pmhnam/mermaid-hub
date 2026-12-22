import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AccessTokens1790294400000 implements MigrationInterface {
  name = 'AccessTokens1790294400000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE access_tokens (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name varchar(80) NOT NULL,
      token_hash char(64) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz,
      last_used_at timestamptz
    )`);
    await queryRunner.query(
      'CREATE UNIQUE INDEX uq_access_tokens_hash ON access_tokens(token_hash)',
    );
    await queryRunner.query(
      'CREATE INDEX idx_access_tokens_user ON access_tokens(user_id, created_at)',
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE access_tokens');
  }
}
