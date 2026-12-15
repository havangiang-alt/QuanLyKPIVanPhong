# REST API CONTRACT THAM CHIẾU (không mặc định framework)
JSON dùng `score`/`ratio` dạng STRING decimal, ID opaque; timezone UTC ISO8601; business date `YYYY-MM-DD`, month `YYYY-MM`. Route chỉ là ví dụ; mapping giữ backward compatibility app cũ.

| Method | Route đề xuất | Permission | Kết quả / constraint |
|---|---|---|---|
| GET | /api/v2/me | authenticated | group history, roles, capabilities |
| GET/POST | /api/v2/catalog | head proposal, leader approve | draft/version, separate approval |
| POST | /api/v2/catalog/{code}/versions/{version}/approve | leadership | effective date, audit |
| GET/POST | /api/v2/week-plans | scoped employee/head | 3 zones, week boundaries |
| POST | /api/v2/week-plans/{id}/approve | head | approve draft idempotently |
| GET/POST | /api/v2/tasks | scope | snapshot points/criteria at assignment |
| POST | /api/v2/tasks/{id}/impact-decisions | head | urgent/reassign/deadline old→new |
| POST | /api/v2/tasks/{id}/submissions | assignee | evidence links owned; resubmit/version |
| POST | /api/v2/tasks/{id}/acceptances | head | grade 100/70/50/0, reason, ledger transaction |
| POST | /api/v2/tasks/{id}/reaccept | head/leader | lock aware, delta ledger |
| POST | /api/v2/tasks/{id}/disputes | assignee | escalation to leader |
| GET/POST | /api/v2/targets | head proposal / leader approval | versions and valid dates |
| GET | /api/v2/kpi/monthly?month= | employee own/head all/leader all | raw+provisional blockers |
| POST | /api/v2/months/{month}/verify | head | reconciliation checks |
| POST | /api/v2/months/{month}/approve | leadership | report version official |
| POST | /api/v2/months/{month}/corrections | leadership approval | Vn+1, no overwrite |
| GET | /api/v2/reports/{id}/download | scope filtered | export secured |
| POST | /api/v2/reports/{id}/acknowledge | accountant | one acknowledgement/version |
| GET/POST | /api/v2/shifts | head/scoped | approved rota and shift change |
| POST | /api/v2/handovers | outgoing + incoming each confirm | no forged second signature |
| GET/POST | /api/v2/vehicle-bookings | driver/head | conflict, legal/safety block |
| POST | /api/v2/journeys/{id}/actuals | driver | record actuals not auto KPI |
| POST | /api/v2/imports/preview | authorized | dry-run validate, no save official |
| POST | /api/v2/imports/{id}/commit | authorized approver | approved import, immutable change log |
| GET/POST | /api/v2/notifications | scoped | read/confirm separate states |

**Example create task request:** `{"catalogVersionId":"cv_123","assignees":[{"employeeId":"e_1","share":"1.0"}],"scale":"1.5","scaleEvidence":"...","dueAt":"2026-12-18T10:00:00Z","priority":"HIGH","idempotencyKey":"..."}`. Server resolves `difficulty` and pool, never uses client-supplied points.

**Example accept:** `{"submissionId":"sub_123","grade":70,"criteriaResults":[{"criterionId":"c1","passed":true}],"reason":"...","idempotencyKey":"..."}`. Reply `{"taskId":"t_123","pool":"12.0000","earned":"8.4000","acceptanceRevision":1,"auditId":"a_123"}`. If after lock: `409 PERIOD_LOCKED` with required correction flow.

**Errors standardized**: `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 RESOURCE_NOT_FOUND` (avoid existence leakage), `409 PERIOD_LOCKED/VEHICLE_OVERLAP/SHARE_INVALID/STALE_VERSION/MONTH_NOT_READY/CATALOG_NOT_EFFECTIVE`, `422 VALIDATION_FAILED`, `429 RATE_LIMITED`. Include correlation id, fieldErrors and retryability. All mutating APIs check If-Match version or explicit concurrency token and replay-safe idempotency key.
