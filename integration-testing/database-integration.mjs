import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const project = process.env.TEST_COMPOSE_PROJECT;
if (!project || !/^domrov-(?:[a-z0-9]+-)*(?:test|ci)$/.test(project)) {
  throw new Error('Set TEST_COMPOSE_PROJECT to a disposable Compose project ending in -test or -ci');
}

function query(service, database, sql) {
  return execFileSync('docker', [
    'compose', '-p', project, 'exec', '-T', service,
    'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'domrov', '-d', database, '-Atc', sql,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

const checks = [
  ['User migrations', 'auth-db', 'auth_db', 'SELECT count(*) FROM migrations', '3'],
  ['Academic migrations', 'academic-db', 'academic_db', 'SELECT count(*) FROM migrations', '7'],
  ['Academic assignment resources', 'academic-db', 'academic_db', "SELECT count(*) FROM information_schema.tables WHERE table_name = 'assignment_resources'", '1'],
  ['Academic rubric criterion', 'academic-db', 'academic_db', "SELECT count(*) FROM information_schema.columns WHERE table_name = 'rubrics' AND column_name = 'criterion'", '1'],
  ['Academic submission approval', 'academic-db', 'academic_db', "SELECT count(*) FROM information_schema.columns WHERE table_name = 'submissions' AND column_name = 'is_approved'", '1'],
  ['Payment migrations', 'payment-db', 'payment_db', 'SELECT count(*) FROM migrations', '5'],
  ['Payment description column', 'payment-db', 'payment_db', "SELECT count(*) FROM information_schema.columns WHERE table_name = 'credit_packages' AND column_name = 'description'", '1'],
  ['Evaluation table', 'evaluation-db', 'evaluation_db', "SELECT count(*) FROM information_schema.tables WHERE table_name = 'evaluations'", '1'],
  ['Code Execution table', 'execution-db', 'execution_db', "SELECT count(*) FROM information_schema.tables WHERE table_name = 'execution_jobs'", '1'],
];

for (const [name, service, database, sql, expected] of checks) {
  assert.equal(query(service, database, sql), expected, name);
  console.log(`PASS ${name}`);
}

const email = `db-${randomUUID()}@example.test`;
const insert = `INSERT INTO users ("firstName", "lastName", email, password) VALUES ('Database', 'Test', '${email}', 'unused')`;
let duplicateRejected = false;
try {
  query('auth-db', 'auth_db', `BEGIN; ${insert}; ${insert}; ROLLBACK;`);
} catch (error) {
  duplicateRejected = String(error.stderr).includes('duplicate key value violates unique constraint');
}
assert.ok(duplicateRejected, 'User email uniqueness must be enforced by PostgreSQL');
assert.equal(query('auth-db', 'auth_db', `SELECT count(*) FROM users WHERE email = '${email}'`), '0', 'failed transaction must roll back');
console.log('PASS User email uniqueness and transaction rollback');
