import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSubmissionApproval1764000006000 implements MigrationInterface {
  name = 'AddSubmissionApproval1764000006000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "is_approved" boolean NOT NULL DEFAULT false');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "submissions" DROP COLUMN IF EXISTS "is_approved"');
  }
}
