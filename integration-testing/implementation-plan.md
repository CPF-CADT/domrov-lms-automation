# Test implementation plan

## Remaining work after 2026-12-04

1. Extend the disposable end-to-end submission flow: the synthetic RabbitMQ request, Evaluation failure, and Academic result update now pass. Prove Academic's own publisher, successful Evaluation, Payment reserve/commit/release, and Code Execution persistence/result publication.
2. Extend broker failure tests for duplicate delivery, ACK/NACK, correlation IDs, and idempotent database state across Payment and Code Execution. Evaluation's malformed delivery reaches a DLQ and its intake retry is bounded, but recovery after a transient outage is not yet proved.
3. Expand API/database/security regression cases across the five services: ownership/IDOR, OTP and refresh replay, webhook replay, injection, upload/path controls, rate limits, secrets, and outbound request controls. Tie each applicable case to an endpoint or event and expected status/state.
4. Replace Evaluation's runtime TypeORM schema synchronization with versioned migrations, then test upgrade and rollback on disposable PostgreSQL.
5. Observe the new full-stack CI job on GitHub and repair any runner-specific failures. Add dependency scanning and agreed coverage thresholds after that baseline is stable.

## Earlier plan (2026-11-28)

## P0 — make results trustworthy

1. Provision developer/CI prerequisites: Node dependencies for each Nest service, the Go toolchain matching `go.mod`, and Docker Desktop or an equivalent isolated runner.
2. CI baseline implemented: `.github/workflows/backend-tests.yml` runs all five service suites on pull requests, builds each service, and uploads Node/Go coverage artifacts. Replace/retire stale `ai-service.yml` and legacy paths in `ci-cd-pipeline.yml` after confirming the intended deployment workflow.
3. Coverage collection is implemented through CI (`jest --coverage` and `go test -coverprofile`). Explicit baseline thresholds remain a team decision; add them after the first CI coverage artifact establishes a reliable baseline.
4. Add unit tests around Evaluation and Code Execution's highest-risk untested behavior. Fix the acknowledgement/retry defects documented in the test matrix first; assert the corrected behavior.

## P1 — integration and contract confidence

1. Disposable PostgreSQL/RabbitMQ infrastructure is implemented in `integration-testing/compose.integration.yml`; extend the full-stack database integration checks to cover service transactions and repository behavior in all five services.
2. Add `supertest` API tests for authentication, authorization/IDOR, validation, standard error responses, and gateway-compatible public routes.
3. Run RabbitMQ contract tests against the definitions imported by Compose/Testcontainers. For each flow, assert routing key, JSON schema/envelope, correlation ID, durable acknowledgement, duplicate delivery behavior, capped retries, and DLQ placement.
4. Add the P0/P1 OWASP cases listed in the service test matrix after the underlying risk is fixed; treat the current static audit as input, not proof of runtime security.

## P2 — sustain the suite

1. Run dependency/SCA and image scanning in CI with an agreed severity policy.
2. Add security configuration tests for headers, CORS, safe defaults, security logging, and infrastructure exposure.
3. Update stale service-path documentation and align RabbitMQ contract docs, definitions, and implementation names. Add a CI check that validates contracts against the broker topology.

## Definition of done

- Every backend service is tested on pull requests and reports a visible test/coverage result.
- Unit, API, database, broker, and security layers are explicitly represented; mocks are not counted as broker/database integration coverage.
- The five cross-service flows in the matrix run in isolated infrastructure and prove retry/DLQ/idempotency behavior.
- All discovered defects have a failing regression test before or with their fix, and the execution report is updated with actual results.
