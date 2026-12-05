import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(repository, 'apps', 'backend');
const composeFile = join(repository, 'integration-testing', 'compose.integration.yml');
const nodeServices = ['user', 'academic', 'payment', 'evaluation'];
const project = `domrov-backend-all-${process.pid}`;
const docker = (args, options = {}) => run('docker', ['compose', '-f', composeFile, '-p', project, ...args], options);

function run(command, args, { cwd = repository, capture = false, env = process.env } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (capture) process.stderr.write(result.stderr || result.stdout || '');
    throw new Error(`${command} ${args.at(-1)} exited with code ${result.status}`);
  }
  return result.stdout;
}

for (const service of nodeServices) {
  if (!existsSync(join(backend, service, 'node_modules', 'jest', 'bin', 'jest.js'))) {
    throw new Error(`${service} dependencies are missing. Run: npm.cmd --prefix apps/backend/${service} ci`);
  }
}

let started = false;
let failed = false;
try {
  started = true;
  docker(['up', '-d', '--wait']);
  docker(['exec', '-T', 'rabbitmq', 'rabbitmqctl', 'await_startup', '--timeout', '60']);
  docker(['exec', '-T', 'rabbitmq', 'rabbitmqctl', 'import_definitions', '/etc/rabbitmq/definitions.json']);

  let ready = false;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const policies = docker(['exec', '-T', 'rabbitmq', 'rabbitmqctl', 'list_policies'], { capture: true });
    if (policies.includes('evaluation-dead-letter')) {
      ready = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error('RabbitMQ definitions did not finish importing');

  for (const service of nodeServices) {
    const serviceDir = join(backend, service);
    const jest = join(serviceDir, 'node_modules', 'jest', 'bin', 'jest.js');
    const args = [jest, '--runInBand', '--coverage'];
    if (service === 'user') args.push('--config', 'jest.all.config.cjs');
    process.stdout.write(`\nRunning ${service} tests...\n`);
    run(process.execPath, args, {
      cwd: serviceDir,
      env: { ...process.env, RABBITMQ_INTEGRATION_URL: 'amqp://integration:integration@127.0.0.1:55672/%2f' },
    });
  }
  process.stdout.write('\nRunning Code Execution Go tests...\n');
  run('go', ['test', './...'], { cwd: join(backend, 'code-execution-go') });
} catch (error) {
  failed = true;
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
} finally {
  if (started) {
    try {
      docker(['down', '--volumes', '--remove-orphans']);
    } catch (error) {
      failed = true;
      process.stderr.write(`Cleanup failed: ${error instanceof Error ? error.message : String(error)}\n`);
    }
  }
}
if (failed) process.exitCode = 1;
