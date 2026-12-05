import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssignmentResources1764000001000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "assignment_resources" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "assignment_id" uuid NOT NULL, "resource_id" uuid NOT NULL, CONSTRAINT "UQ_assignment_resources_assignment_resource" UNIQUE ("assignment_id", "resource_id"), CONSTRAINT "PK_assignment_resources" PRIMARY KEY ("id"), CONSTRAINT "FK_assignment_resources_assignment" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE, CONSTRAINT "FK_assignment_resources_resource" FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE CASCADE)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "assignment_resources"`);
  }
}
