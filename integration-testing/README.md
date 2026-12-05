# Backend test assurance

## Current verification (2026-12-04, Asia/Bangkok)

From the repository root, `npm.cmd run test:all` passed 83 NestJS tests with zero skipped (73 service tests plus 10 live RabbitMQ cases), as well as the Code Execution Go tests. It removed its disposable broker/database containers afterward. A separate full-stack run applied User, Academic, and Payment migrations, started all five services on fresh databases, and passed `database-integration.mjs` and `full-stack-smoke.mjs`. The smoke test includes a real User token accepted by Academic, Payment, and Evaluation, a cross-user class edit rejection, and a RabbitMQ Evaluation-to-Academic failure flow with duplicate and dead-letter checks.

The full-stack checks are now defined in `.github/workflows/backend-tests.yml`. They are verified locally; the new CI job has not yet run on GitHub. See [execution-report.md](execution-report.md) for exact commands and remaining gaps. Payment credit transitions, Code Execution worker results, and broad OWASP regression coverage remain open.

## checklist status

- [x] **Write and run unit tests across all five backend services.** User 13, Academic 13, Payment 27, and Evaluation 20 service tests pass; Code Execution Go tests pass. The root command also runs 10 live RabbitMQ tests, giving 83 passing NestJS tests and zero skipped.
- [ ] **Test APIs, database operations, validation, permissions, error handling, and OWASP Top 10 security.** The disposable full-stack run passed selected HTTP authorization/IDOR, validation, expired-JWT, migration, uniqueness, and rollback checks. The [security matrix](service-test-matrix.md) still lists untested OTP/refresh replay, webhook replay, injection, upload/path, rate limit, and secret exposure boundaries. A complete OWASP Top 10 claim is not yet supported.
- [ ] **Test communication between services through RabbitMQ.** Ten live routing/envelope cases pass. Evaluation-to-Academic failure delivery, duplicate handling, and invalid-message dead-lettering pass. Payment credit state transitions, Code Execution worker results, and successful evaluation delivery still need live assertions.
- [x] **Fix the failing tests, dependencies, and backend defects found so far.** The current local suites pass. Fixes include Payment migration/healthcheck, Code Execution expired-JWT handling, and Evaluation string IDs/retry handling. New failures found while extending integration tests remain follow-up work.
- [ ] **Verify services individually and together.** All five services passed readiness checks; User-issued JWTs worked at Academic, Payment, and Evaluation. A complete paid submission-to-successful-result workflow remains unverified.
- [ ] **Integrate automated tests into CI and document results.** The workflow, [commands](test-commands.md), and [execution report](execution-report.md) are present locally. The new GitHub Actions workflow has not yet been observed passing on GitHub.

## Earlier snapshot (2026-11-29)

This folder is the evidence and delivery plan for the microservice test assignment. It was created from a repository audit on 2026-11-28 (Asia/Bangkok).

## At a glance

| Result | Count | Meaning |
| --- | ---: | --- |
| ✅ Passed | 20 suites / 64 tests | All runnable NestJS unit and security tests passed. |
| ❌ Failed | 0 | No failures in the final NestJS test run. |
| ⏸ Blocked | 2 areas | Go is unavailable; Docker Desktop is not running for live PostgreSQL/RabbitMQ tests. |
| ⚠️ Not complete | 3 areas | Broker behavior, database integration, and full service-to-service workflow still need execution. |

Read [final-test-report.md](final-test-report.md) first for the simple pass/fail handoff.

- [Service test matrix](service-test-matrix.md) records what exists, what was executed, and the missing coverage.
- [Execution report](execution-report.md) records actual commands and environmental blockers.
- [Test commands](test-commands.md) is the single local-command runbook for unit, coverage, RabbitMQ, and Compose checks.
- [Final test status report](final-test-report.md) is the concise pass/fail handoff.
- [Test type guide](test-type-guide.md) maps regression, smoke, security, performance, load, stress, usability, and recovery tests to each module.
- [Implementation plan](implementation-plan.md) turns the gaps into safe, prioritized work.

The repository was inspected as five backend services: User, Academic, Payment, Evaluation, and Code Execution. Existing test files alone must not be interpreted as passing test coverage; see the execution report.

## Quick start on a prepared development machine

```powershell
npm.cmd run test:all
```

Run that command from the repository root with Docker Desktop, the four Node service dependencies, and Go installed. See [test-commands.md](test-commands.md) for dependency installation and separate full-stack commands.

Use a disposable Compose/Testcontainers PostgreSQL and RabbitMQ environment before executing integration flows. Never run destructive test setup against shared infrastructure.

## Isolated broker and database environment

`compose.integration.yml` uses only disposable containers and loopback ports (`55432`, `55672`, and `55673`). It does not reuse the development Compose volumes or credentials.

```powershell
docker compose -f integration-testing/compose.integration.yml up -d --wait
# Run the broker/database integration tests here.
docker compose -f integration-testing/compose.integration.yml down --volumes --remove-orphans
```

The local CI workflow `.github/workflows/backend-tests.yml` runs all five service test suites on pull requests, uploads coverage artifacts, runs the User broker tests, and defines a full-stack migration/API smoke job. Its GitHub execution still needs verification.

