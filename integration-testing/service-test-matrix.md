# Service test matrix

## Verified 2026-12-04

| Service | Unit tests | Live API / permissions | Real database | RabbitMQ | Security gaps |
| --- | --- | --- | --- | --- | --- |
| User | 13 passed | Registration, verification, validation, private profile, duplicate account | 3 migrations; email uniqueness and rollback | `user.created` envelope and routing in 10-case broker suite | OTP limits, refresh/logout replay, full error exposure audit |
| Academic | 13 passed | User JWT creates and lists a class; another user cannot edit it | 5 migrations; live class, assignment, resource, and submission persistence | Consumes `evaluation.failed` and updates a real submission; success path remains open | Broader IDOR, upload/path, and injection cases |
| Payment | 27 passed | User JWT reads own wallet; public package read | 5 migrations; package description column checked | Credit command routes tested; transaction state not yet proved | Webhook replay, payment ownership, concurrent reservations |
| Evaluation | 20 passed | User JWT reads quota; private evaluation route rejects anonymous access | Table creation and live request persistence checked; TypeORM currently synchronizes schema | Consumes `evaluation.requested`, publishes failed result, ignores duplicate, and dead-letters invalid payload; successful AI path remains open | More IDOR and quota/payment boundary cases |
| Code Execution (Go) | Go packages pass | Readiness, private route, malformed JSON, expired JWT | `execution_jobs` table creation checked | Route and NACK unit cases; live worker result not yet proved | Sandbox escape, resource limits, replay, and Docker socket exposure |

The full-stack API checks verify User-issued identity across services and one RabbitMQ Evaluation-to-Academic failure flow. They do not yet prove Payment credit transitions, a successful AI result, or Code Execution worker state. CI is configured for these checks but has not yet run on GitHub.

## Earlier snapshot (2026-11-28)

Legend: ✅ passed locally · ⚠️ test exists but uses mocks or needs more coverage · ⏸ blocked by a local prerequisite · — not yet implemented.

| Service | Local result | API / permissions | Database | RabbitMQ | Security | Next important work |
| --- | --- | --- | --- | --- | --- | --- |
| User | ✅ 4 suites / 13 tests | ✅ JWT + roles | — | ⚠️ mock only | ✅ JWT + admin roles | Refresh/logout replay and OTP limits |
| Academic | ✅ 4 suites / 13 tests | ⚠️ service-level | — | ⚠️ mock only | ⚠️ storage validation | Real Postgres and broker flow |
| Payment | ✅ 8 suites / 27 tests | ⚠️ gateway/guard | — | ⚠️ mock only | ✅ JWT, admin, safe mock QR | Transaction concurrency and webhook replay |
| Evaluation | ✅ 4 suites / 11 tests | ✅ IDOR + admin | — | ⚠️ ACK/NACK unit tests | ✅ credentials/redaction | Quota and payment state transitions |
| Code Execution (Go) | ⏸ Go unavailable | ⚠️ unit tests added | — | ⚠️ NACK/requeue tests added | ✅ sandbox boundaries | Install Go; run tests and live worker flow |

## Cross-service flows to prove with a real broker

| Flow | Assertions |
| --- | --- |
| Academic → Evaluation | Contract-valid `evaluation.requested`, routing key, envelope/correlation ID, durable delivery, idempotent consumer state change |
| Evaluation → Payment | `credit.reserve`, `credit.commit`, and `credit.release` handle duplicates, ordering, failures, and correlation IDs |
| Evaluation → Academic | `evaluation.completed` and `evaluation.failed` update the expected submission only once |
| Evaluation → User | Notification event is authorized, actionable, and does not expose another user's result |
| Evaluation ↔ Code Execution | Request/result validation, persistence before acknowledgement, failure propagation, bounded retry, DLQ |

## Contract/topology discrepancies needing resolution before integration tests

- `infra/rabbitmq/definitions.json` does not declare the code-execution worker/bindings, an evaluation-failed binding, or retry/DLX exchanges and queues.
- The RabbitMQ contracts documentation uses older `domrov.ai.*` queue names while definitions use `domrov.evaluation.*`.
- The Code Execution delivery handler acknowledges even if result persistence or publish fails; Evaluation requeues failures indefinitely. These behaviors require defect fixes and regression tests before a trustworthy end-to-end result is possible.

## Security test matrix (first regressions)

| Priority | Regression | Expected safe behavior |
| --- | --- | --- |
| P0 | Cross-user evaluation/result read | 401/403/404 without disclosing another user's record |
| P0 | Expired/replayed Go JWT | Request is rejected before execution or state access |
| P0 | Login/OTP brute force | Attempts are rate-limited and responses avoid account enumeration |
| P0 | Sandbox command injection / Docker socket exposure | Malicious input cannot invoke host commands or reach Docker control plane |
| P0 | Evaluation mass assignment / unauthenticated route | Request fields are whitelisted and sensitive endpoints fail closed |
| P1 | Path traversal/malicious upload | Path remains contained; invalid type/size is rejected |
| P1 | Webhook/message replay | Signature/schema/correlation/idempotency controls reject or safely coalesce replays |
| P2 | Headers, CORS, defaults, secret/error leakage | Safe defaults and sanitized errors/logs are asserted |
