# Test execution report

## Latest local run: 2026-12-04 (Asia/Bangkok)

| Area | Command or check | Result |
| --- | --- | --- |
| All backend test suites from repository root | `npm.cmd run test:all` | Passed: User 23, Academic 13, Payment 27, Evaluation 20 (83 Node.js tests, 0 skipped), plus Code Execution Go tests. Disposable PostgreSQL/RabbitMQ containers and volumes were removed. |
| User | `npm.cmd test` or `npx jest --runInBand --coverage` | Passed: 4 suites, 13 tests, 0 skipped. The broker suite is selected separately by `npm.cmd run test:rabbitmq`. |
| Academic | `npm.cmd test` | Passed: 4 suites, 13 tests. |
| Payment | `npm.cmd test` | Passed: 8 suites, 27 tests. |
| Evaluation | `npm.cmd test` | Passed: 6 suites, 20 tests. |
| Code Execution | `go test ./...` | Passed: 4 tested packages, including new JWT expiry cases. |
| User unit + live broker together | `npm.cmd run test:all` with `integration-testing/compose.integration.yml` | Passed: 5 suites, 23 tests, 0 skipped; includes 10 live routing/envelope cases. |
| Full backend startup | `docker compose -p domrov-checklist-test` with five databases, broker, and five services | All dependencies and services healthy. |
| Migrations | User, Academic, and Payment `migration:run` commands | Passed: 3, 5, and 5 migrations respectively. Evaluation currently uses TypeORM synchronization; Code Execution creates its table on startup. |
| Real database | `node integration-testing/database-integration.mjs` | Passed: migration counts, Payment description column, Evaluation/Execution tables, User email uniqueness, and rollback. |
| Live API and cross-service flow | `node integration-testing/full-stack-smoke.mjs` with `SMOKE_ALLOW_WRITES=1`, `SMOKE_JWT_SECRET=local-access-secret`, `SMOKE_RABBITMQ_FLOW=1`, and `TEST_COMPOSE_PROJECT=domrov-checklist-test` | Passed: five readiness endpoints; private-route, validation, and expired-JWT checks; User registration/verification; User JWT accepted by Academic, Payment, and Evaluation; cross-user class edit rejected; a RabbitMQ evaluation request consumed by Evaluation, failed result consumed by Academic, duplicate request idempotency, and invalid request dead-lettering. |

Defects found and fixed in this run: Payment's Compose healthcheck used `wget` absent from its runtime image; Payment omitted the `description` migration and returned 500 for credit packages; Code Execution accepted expired signed JWTs; Evaluation stored User's string ID in a UUID column and indefinitely requeued the resulting database error. Evaluation now accepts string IDs, sends invalid database deliveries to a dead-letter queue, and requeues other intake failures at most once. The Evaluation and Code Execution build contexts also included local generated files, so `.dockerignore` files now exclude them.

The new full-stack CI job is defined but has not run on GitHub yet. The standalone live broker suite checks routing; the full-stack smoke proves the Evaluation-to-Academic failure path and malformed-message dead-lettering. Successful AI evaluation, Payment credit transitions, Code Execution worker results, broader OWASP regression coverage, and performance/recovery testing remain unverified.

## Earlier run: 2026-11-29

**Last updated:** 2026-11-29 (Asia/Bangkok)  
**Scope:** User, Academic, Payment, Evaluation, Code Execution, RabbitMQ topology, coverage, and CI.

## Verified results

| Area | Command | Result |
| --- | --- | --- |
| User unit/regression | `apps/backend/user: npm.cmd test` | Passed: 4 suites, 13 tests. |
| Academic unit/regression | `apps/backend/academic: npm.cmd test` | Passed: 4 suites, 13 tests. |
| Payment unit/regression | `apps/backend/payment: npm.cmd test` | Passed: 8 suites, 27 tests. |
| Evaluation unit/regression | `apps/backend/evaluation: npx jest --runInBand --coverage` | Passed: 6 suites, 19 tests. |
| Code Execution unit/regression | `apps/backend/code-execution-go: go test ./...` | Passed: 3 test packages; no failures. |
| RabbitMQ broker integration | `apps/backend/user: npm.cmd run test:rabbitmq` | Passed: 10 live routing and envelope cases. |
| RabbitMQ queue drain | RabbitMQ Management API after the broker test | Passed: six durable workflow queues each had `messages=0`, `messages_ready=0`, and `messages_unacknowledged=0`. |

## Coverage baseline

Coverage is an aid to testing, not proof of behavior. Current totals include application instrumentation and logging code, which lowers the repository-wide percentage. The important business-path result is shown separately where available.

| Service | Statements | Branches | Functions | Lines | Status |
| --- | ---: | ---: | ---: | ---: | --- |
| User | 46.97% | 23.67% | 35.15% | 49.17% | Below the initial 50/40 policy. |
| Academic | 43.31% | 22.27% | 35.46% | 49.93% | Below the initial 50/40 policy. |
| Payment | 40.97% | 23.29% | 34.00% | 43.68% | Below the initial 50/40 policy. |
| Evaluation | 60.85% | 40.80% | 40.90% | 64.56% | Statements, branches, and lines meet the initial policy; functions remain below 50%. |
| Code Execution | Not yet measured reliably | Not yet measured reliably | Not yet measured reliably | Not yet measured reliably | `go test ./...` passes; establish a clean `coverage.out` baseline before setting a Go threshold. |

### Coverage added on 2026-11-29

Evaluation gained unit tests for duplicate request handling, job publication, successful and failed evaluation processing, free-quota accounting, and valid/unavailable/invalid Ollama responses. Its totals rose from **41.82% statements / 24.52% branches / 42.99% lines** to **60.85% / 40.80% / 64.56%**.

## Integration and workflow status

| Area | Status | Evidence or remaining work |
| --- | --- | --- |
| Disposable PostgreSQL/RabbitMQ environment | Ready | `integration-testing/compose.integration.yml` starts isolated containers on ports 55432, 55672, and 55673. |
| RabbitMQ route/envelope test | Passed | Validates durable routing for User, Evaluation, Academic, Payment, notification, and Code Execution routes. |
| API integration | Not implemented | Add HTTP tests against an isolated running service for authentication, ownership/IDOR, validation, and standard errors. |
| PostgreSQL integration | Not implemented | Add migrations/repository tests for constraints, transactions, and rollback. |
| RabbitMQ recovery/idempotency | Not implemented | Add duplicate delivery, retry cap, DLQ, ACK/NACK recovery, and persisted-state assertions. |
| OWASP regression automation | Partial | Targeted authorization, path traversal, sandbox, validation, and secret-redaction checks exist; a complete executable OWASP regression matrix does not. |
| Full Compose smoke workflow | Not passed | An already-running `domrov` project owns the standard ports. Its User, Academic, Payment, and Evaluation readiness endpoints returned 200; Code Execution (3005) and Gateway (8088) were unreachable. The isolated test project created for the attempt was stopped and removed. |
| CI | Partial | `.github/workflows/backend-tests.yml` runs Node coverage/unit tests, Go test/race/vet/build, disposable infrastructure, and the RabbitMQ test. API/database/full-flow/security integration jobs and enforced thresholds remain to be added. |

## Important notes

- All database tests currently use mocks; passing unit tests do not prove migration or transaction behavior.
- The broker integration test confirms messages are routed and acknowledged, and that the inspected queues drained. It does not yet prove retry, DLQ, or consumer idempotency behavior.
- Use the isolated broker/database only; do not run destructive setup against development or production resources.

See [test-commands.md](test-commands.md) for every reproducible command.
