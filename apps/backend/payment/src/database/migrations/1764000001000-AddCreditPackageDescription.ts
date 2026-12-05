import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCreditPackageDescription1764000001000 implements MigrationInterface {
  name = 'AddCreditPackageDescription1764000001000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "credit_packages" ADD COLUMN IF NOT EXISTS "description" text');
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('credit_packages', 'description');
  }
}
