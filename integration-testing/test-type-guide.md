# Test type guide

Use this page to choose the right test for each change. Run all tests only against local or isolated infrastructure—never production.

| Test type | Simple meaning | Best modules / flows | Status | Tool / command |
| --- | --- | --- | --- | --- |
| Regression | Check new changes did not break old features | User auth/roles, Academic submissions, Payment reservations, Evaluation IDOR, Code Execution sandbox | ✅ Automated | `npm.cmd test` per NestJS service; `go test ./...` |
| Smoke | Quickly check backend services start and respond | Five health endpoints and protected API routes | ✅ Five-service backend smoke passed on 2026-12-04; gateway not covered | `node integration-testing/full-stack-smoke.mjs` against the disposable full backend stack |
| Sanity | Check the feature just changed | Changed service or RabbitMQ route | ✅ Partly automated | Run that service's unit suite; `npm.cmd run test:rabbitmq` for messages |
| Security | Find security weaknesses | User JWT/admin, Evaluation IDOR/secrets, Code sandbox | ✅ Targeted coverage | Existing unit/security suites; next: OTP limits and payment webhook replay |
| Performance | Check speed and responsiveness | Login/refresh, submissions, payment reserve, evaluation queue | — Not implemented | k6 against isolated Compose; record p95/p99 and error rate |
| Load | Check expected user traffic | User auth, Academic enqueue, Payment reserve, Evaluation queue | — Not implemented | k6; track RPS, queue lag, DB connections, CPU/memory |
| Stress | Test beyond normal limits | Evaluation and Code Execution queues only | — Not implemented | Bounded k6 test on isolated Compose only |
| Usability | Check whether the UI is easy to use | React student/admin sign-in, class, payment flows | — Not implemented | Playwright or Cypress browser tests |
| Recovery | Check recovery after failure | RabbitMQ, each database, each service restart | ⚠️ Evaluation retry and DLQ checks pass; restart recovery remains open | Isolated Compose restart tests; verify readiness, redelivery, queue drain, no duplicate result/ledger |

## Service smoke endpoints

| Module | Endpoint |
| --- | --- |
| User | `http://localhost:3001/health/ready` |
| Academic | `http://localhost:3002/api/academic/health/ready` |
| Payment | `http://localhost:3003/health/ready` |
| Evaluation | `http://localhost:3004/health/ready` |
| Code Execution | `http://localhost:3005/health/ready` |
| Gateway | `http://localhost:8088` |

## Initial coverage policy

Apply the initial CI threshold separately to each NestJS service: **50% lines, functions, and statements; 40% branches**. Publish Go coverage first with `go test -coverprofile`, then set its threshold from the measured baseline. Raise each threshold by 5% after a stable release and never permit coverage to decrease on changed files.

## Full workflow success criteria (2026-11-29 snapshot)

| Criterion | Status | Evidence / next action |
| --- | --- | --- |
| 1. Docker Desktop engine is running, then start the full Compose stack. | ⚠️ Partial | Docker Desktop was running. An isolated `domrov-workflow-test` stack was built, but the existing `domrov` project occupied the standard ports, preventing a clean full-stack start. |
| 2. Every endpoint above returns its ready response. | ⚠️ Partial | User, Academic, Payment, and Evaluation returned HTTP 200. Code Execution (`3005`) and Gateway (`8088`) were unreachable on the existing stack. |
| 3. Run unit/regression suites, Go tests, and `npm.cmd run test:rabbitmq`. | ✅ Passed | User 4/13, Academic 4/13, Payment 8/27, Evaluation 6/19, Code Execution Go tests, and the 10-case RabbitMQ integration suite passed. |
| 4. Verify broker queue depth returns to zero after a valid test flow and no message is duplicated. | ⚠️ Partial | The six durable workflow queues were verified at zero messages, ready messages, and unacknowledged messages after the live routing flow. Explicit duplicate-delivery/idempotency, retry, and DLQ tests still need to be added. |
| 5. Stop only the stack started for testing. | ✅ Passed | Only `domrov-workflow-test`, the isolated project started for this attempt, was stopped and removed. |

**Current result:** the unit and broker-routing portions pass, but full workflow acceptance is **not yet passed**. Stop or repair the existing `domrov` stack, then rerun the [full Compose smoke test](test-commands.md#full-compose-smoke-test).
