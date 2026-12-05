# Final test status report

## Current result: 2026-12-04 (Asia/Bangkok)

**Partially passed.** The repository-root `npm.cmd run test:all` command passed 83 NestJS tests (including 10 live RabbitMQ cases) with zero skipped, plus the Go tests, and removed its disposable Compose stack. A separate disposable five-service stack passed migrations, database constraint/rollback checks, readiness, API authorization/validation checks, User-to-Academic/Payment/Evaluation JWT flows, and an Evaluation-to-Academic broker failure flow with duplicate and dead-letter checks. Payment migration and healthcheck defects, a Code Execution expired-JWT defect, and Evaluation user ID/retry defects were fixed during this run.

The new CI full-stack job is configured locally but has not yet run on GitHub. Payment credit transitions, Code Execution worker results, successful AI evaluation, and comprehensive OWASP Top 10 regression coverage are still open. See [execution-report.md](execution-report.md) for exact evidence.

## Earlier result: 2026-11-29

**Date:** 2026-11-29 (Asia/Bangkok)  
**Overall status:** **Partially passed** — all unit/security suites pass and the isolated database/broker stack passes health checks. Full broker/database behavior and end-to-end service workflow tests still need implementation and execution.

## Passed

| Service | Command | Suites | Tests | Status |
| --- | --- | ---: | ---: | --- |
| User | `apps/backend/user: npm.cmd test` | 4 | 13 | Passed |
| Academic | `apps/backend/academic: npm.cmd test` | 4 | 13 | Passed |
| Payment | `apps/backend/payment: npm.cmd test` | 8 | 27 | Passed |
| Evaluation | `apps/backend/evaluation: npx jest --runInBand --coverage` | 6 | 19 | Passed |
| Code Execution | `apps/backend/code-execution-go: go test ./...` | 3 packages | 7 | Passed |

**Total passed:** 22 NestJS suites plus 3 Go packages; 72 NestJS automated tests, plus the 10-case live RabbitMQ integration suite.

## Failures

There are **no failing executable NestJS unit tests** in the final run.

## Blocked / not yet passed

| Area | Status | Reason / required action |
| --- | --- | --- |
| PostgreSQL integration execution | Ready | The isolated Postgres/RabbitMQ stack started and passed health checks; database behavior tests still need to be added and run. |
| RabbitMQ routing integration | Passed | 10 live-broker cases passed: `user.created`, Evaluation requested/job/completed/failed, Code Execution requested, all three payment credit commands, and notification requested. |
| Full microservice workflow | Not passed | Cannot be verified until the isolated environment and Code Execution service tests run together. |
| Coverage thresholds | Incomplete | CI now collects coverage artifacts for all five services; explicit minimum thresholds are still not configured. |

## Coverage update

Evaluation coverage is now **60.85% statements, 40.80% branches, 40.90% functions, and 64.56% lines**, after tests were added for processing, quota accounting, and Ollama provider failures. User, Academic, and Payment remain below the initial policy baseline; see [execution-report.md](execution-report.md) for exact figures and [test-commands.md](test-commands.md) for reproducible commands.

See [test-type-guide.md](test-type-guide.md) for the module-by-module test selection, safe external tools, smoke endpoints, and recommended initial coverage policy.

## Fixed during this test cycle

- User async account lookup and RabbitMQ correlation-ID assertion.
- Academic evaluation-request test fixtures updated to the current contract.
- Payment package-lock inconsistency, obsolete dependency mocks, and stale gateway/RabbitMQ/Bakong expectations.
- Evaluation authorization defects: evaluation reads are now JWT-protected and owner-scoped; the admin status endpoint now requires JWT plus administrator permission.
- Code Execution RabbitMQ result-loss defect: failed result persistence or publication now NACKs/requeues rather than ACKing and losing the message.
- Code Execution Windows path-traversal defect: paths beginning with `../` or `/` are now rejected before workspace writes.
- Security regressions: User JWT/admin authorization, Evaluation IDOR/admin/credential-redaction validation, and Code Execution sandbox injection/traversal/size boundaries.
- CI: automatic push/PR test-and-build workflow now covers all five backend services and uploads coverage artifacts.

See [execution-report.md](execution-report.md) for detailed commands and [service-test-matrix.md](service-test-matrix.md) for coverage gaps.
