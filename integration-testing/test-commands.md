# Test commands

Run these commands from the repository root in PowerShell. Use `npm ci` when dependencies have changed or `node_modules` is absent; it is not necessary before every local test run.

## Prerequisites

```powershell
docker version
docker compose version
node --version
go version
```

Docker Desktop must be running for RabbitMQ, PostgreSQL, and full-stack commands.

## Run all backend test suites from the repository root

```powershell
Set-Location D:\Y4\Dev-Op\domrov-lms-automation
npm.cmd run test:all
```

This root command starts a disposable PostgreSQL/RabbitMQ Compose project, runs the User unit and live broker suites, then runs Academic, Payment, Evaluation, and Code Execution Go tests. It generates Node.js coverage reports and removes its Compose containers and volumes even if a test fails. The latest run passed 83 Node.js tests and the Go tests with zero skipped Node.js tests. Install each Node service's dependencies first with `npm.cmd --prefix apps/backend/<service> ci` if needed. Full-stack database, API, and cross-service smoke checks use the separate commands below.

## Run all unit and regression suites

```powershell
Set-Location D:\Y4\Dev-Op\domrov-lms-automation
Push-Location apps/backend/user; npm.cmd test; Pop-Location
Push-Location apps/backend/academic; npm.cmd test; Pop-Location
Push-Location apps/backend/payment; npm.cmd test; Pop-Location
Push-Location apps/backend/evaluation; npm.cmd test; Pop-Location
Push-Location apps/backend/code-execution-go; go test ./...; Pop-Location
```

## Generate Node.js coverage reports

Each command writes an HTML and LCOV report under that service's `coverage/` directory.

```powershell
Push-Location apps/backend/user; npx jest --runInBand --coverage; Pop-Location
Push-Location apps/backend/academic; npx jest --runInBand --coverage; Pop-Location
Push-Location apps/backend/payment; npx jest --runInBand --coverage; Pop-Location
Push-Location apps/backend/evaluation; npx jest --runInBand --coverage; Pop-Location
```

## Run Go quality checks

```powershell
Push-Location apps/backend/code-execution-go
go test ./...
go test -race ./...
go vet ./...
go build ./cmd/server
Pop-Location
```

## Run isolated RabbitMQ integration tests

This uses `integration-testing/compose.integration.yml`, with isolated loopback ports 55432, 55672, and 55673. It does not use development Compose volumes or credentials.
The User unit/coverage command runs four suites with zero skipped tests. With the disposable broker running, `test:all` from inside `apps/backend/user` runs those four suites and the 10-case live broker suite together: 23 tests, zero skipped. It fails if the broker is unavailable. The root command above handles broker startup and teardown automatically.

```powershell
docker compose -f integration-testing/compose.integration.yml up -d --wait
docker compose -f integration-testing/compose.integration.yml exec -T rabbitmq rabbitmqctl await_startup --timeout 60
docker compose -f integration-testing/compose.integration.yml exec -T rabbitmq rabbitmqctl import_definitions /etc/rabbitmq/definitions.json

Push-Location apps/backend/user
npm.cmd run test:all
Pop-Location

docker compose -f integration-testing/compose.integration.yml down --volumes --remove-orphans
```

To inspect queue depth before teardown:

```powershell
$token = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes('integration:integration'))
Invoke-RestMethod -Headers @{ Authorization = "Basic $token" } -Uri 'http://127.0.0.1:55673/api/queues/%2F' |
  Select-Object name,messages,messages_ready,messages_unacknowledged
```

## Full backend integration run

Use a fresh Compose project with ports 3001-3005, 5672, and 15672 free. The project name keeps its databases separate from development data. The database script checks migrations, table creation, email uniqueness, and transaction rollback. The API script checks all five services, authorization, validation, User registration, and a real User token used at Academic, Payment, and Evaluation.

```powershell
$env:NODE_ENV = 'test' # User service retains the OTP without an SMTP server.
docker compose -p domrov-checklist-test up -d --wait auth-db academic-db payment-db evaluation-db execution-db rabbitmq
docker compose -p domrov-checklist-test exec -T rabbitmq rabbitmqctl await_startup --timeout 60
docker compose -p domrov-checklist-test exec -T rabbitmq rabbitmqctl import_definitions /etc/rabbitmq/definitions.json
docker compose -p domrov-checklist-test build user academic-service payment-service evaluation-service code-execution
docker compose -p domrov-checklist-test run --rm --no-deps user npm run migration:run
docker compose -p domrov-checklist-test run --rm --no-deps academic-service npm run migration:run
docker compose -p domrov-checklist-test run --rm --no-deps payment-service npm run migration:run
$env:OLLAMA_BASE_URL = 'http://127.0.0.1:9' # Force the disposable failure path.
$env:OLLAMA_TIMEOUT_MS = '1000'
docker compose -p domrov-checklist-test up -d --wait user academic-service payment-service evaluation-service code-execution

$env:TEST_COMPOSE_PROJECT = 'domrov-checklist-test'
$env:SMOKE_ALLOW_WRITES = '1'
$env:SMOKE_JWT_SECRET = 'local-access-secret' # Match JWT_ACCESS_SECRET for this stack.
$env:SMOKE_RABBITMQ_FLOW = '1'
node integration-testing/database-integration.mjs
node integration-testing/full-stack-smoke.mjs

docker compose -p domrov-checklist-test down --volumes --remove-orphans
```

The full-stack run creates disposable accounts, classes, an assignment, a resource, and submissions. It publishes an evaluation request through RabbitMQ, verifies Evaluation and Academic consume the failure result, checks duplicate request idempotency, and checks malformed requests reach the dead-letter queue. The Payment credit path and Code Execution worker path remain outside this run.

## CI-equivalent command summary

GitHub Actions runs the commands in `.github/workflows/backend-tests.yml`: Node coverage and builds, Go race/vet/build, isolated RabbitMQ routing, and the full backend integration run above. The new CI job is defined locally but has not yet been observed on GitHub.
