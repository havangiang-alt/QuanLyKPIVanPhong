# RBAC + DATA SCOPING (AGREED core / PROPOSED permission codes)
| Resource/action | EMPLOYEE | HEAD | LEADERSHIP | ACCOUNTANT | IT |
|---|---|---|---|---|---|
| own_tasks:read/write_progress | Own | all 7 | read all | none | technical only |
| group_schedule:read | limited peers within group, non-sensitive | all | all | none | technical only |
| own_score:read | Own | all 7 | all | official summary only | none by default |
| task_plan:approve | no | yes | escalation | no | no |
| acceptance:approve | no | yes (not own) | disputes/post-lock | no | no |
| target:propose | personal request | yes | yes | no | no |
| target:approve | no | no | yes | no | no |
| catalog:approve | no | proposal | yes | no | no |
| report:verify/publish | no | verify | approve/publish | no | no |
| report:receive/ack | no | view state | view state | yes, per version | no |
| audit:read | own subset | relevant 7 | all | relevant delivery | security metadata only |
| technical:manage | no | no | no | no | yes |

Enforcement: route/API/service checks with authenticated user and organization scope (if existing app multi-tenant). Do not trust client-provided `userId`, group, grade, amount, approvedBy. Use per-record authorization on evidence download, reports and generated export. No shared passwords or guard station common account. Never return private KPI from group schedule endpoints. Inspectors delegated per explicit assignment, not full head privileges. Avoid unneeded PII in driver/shift notifications.
