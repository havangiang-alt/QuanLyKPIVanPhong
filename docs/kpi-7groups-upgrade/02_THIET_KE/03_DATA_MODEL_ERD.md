# MÔ HÌNH DỮ LIỆU LOGIC / ERD (tham chiếu, ánh xạ schema repo trước)
```mermaid
erDiagram
  EMPLOYEE ||--o{ GROUP_MEMBERSHIP : has
  WORK_GROUP ||--o{ GROUP_MEMBERSHIP : contains
  WORK_GROUP ||--o{ KPI_CATALOG : owns
  KPI_CATALOG ||--o{ KPI_CATALOG_VERSION : versions
  KPI_CATALOG_VERSION ||--o{ KPI_TASK : snapshots
  WEEK_PLAN ||--o{ KPI_TASK : groups
  KPI_TASK ||--o{ TASK_ASSIGNMENT : assigns
  EMPLOYEE ||--o{ TASK_ASSIGNMENT : performs
  KPI_TASK ||--o{ TASK_SUBMISSION : submits
  KPI_TASK ||--o{ TASK_ACCEPTANCE : reviews
  KPI_TASK ||--o{ TASK_DECISION : changes
  MONTH_PERIOD ||--o{ MONTH_TARGET : targets
  EMPLOYEE ||--o{ MONTH_TARGET : targeted
  MONTH_PERIOD ||--o{ MONTH_REPORT : reports
  MONTH_REPORT ||--o{ REPORT_DELIVERY : delivered
  WORK_GROUP ||--o{ SHIFT : schedules
  SHIFT ||--o{ SHIFT_HANDOVER : handover
  VEHICLE ||--o{ VEHICLE_BOOKING : booked
  VEHICLE_BOOKING ||--o{ JOURNEY_LOG : logs
  EMPLOYEE ||--o{ AUDIT_EVENT : actors
```
## Entities, khóa và invariants
- `employee(id, code, active, account_id nullable)`; `work_group(code)` 7 nhóm; `group_membership(employee_id,group_id,effective_from,to)` không trùng không hợp lệ.
- `kpi_catalog(code,group_id,status)`; `kpi_catalog_version(catalog_id,version,difficulty,base_score,criteria_json,critical_json,scale_thresholds_json,effective_from,approved_by/at,status)` UNIQUE(code,version). Không cho sửa ACTIVE bằng UPDATE; tạo version mới.
- `kpi_task(id,code_version_id,plan_id,task_type,week_zone,priority,due_at,service_month,assigned_pool_snapshot,scale_snapshot,status,accepted_at,legacy_ref)`; `task_assignment(task_id,employee_id,share,status)` aggregate share =1 for approved task; `task_week_visibility(task_id,week_start,zone)` no duplication.
- `task_submission(id,task_id,version,submitted_by,submitted_at,evidence_refs)`; `task_acceptance(id,task_id,submission_id,grade,criteria_json,reviewer_id,reason,mode,accepted_at,points_snapshot,revision)`; `task_score_ledger(task_id,assignee_id,month,revision,amount_delta,source_acceptance_id,created_at)` idempotent unique source/ref; SUM produces latest effective earned, not sum all historical snapshots.
- `task_decision(id,task_id,type,old_json,new_json,reason,actor_id,approved_by,approved_at)` for urgency/reassign/deadline/cancellation; `task_exception` overload/absence/late/complaint.
- `month_period(id,month,status,timezone)`; `month_target(id,employee_id,month,amount,version,approved_by/at,effective_at,proration_justification)`; `grading_policy(id,group_id nullable,version,a_min,b_min,status,effective_month)`.
- `monthly_score_snapshot(id,employee_id,month,report_version_id,earned,target,achievement_pct,grade,status,calculated_at,policy_version)`; `monthly_report(id,month,version,head_verified_by,leader_approved_by,content_hash,published_at,immutable_snapshot_uri)`; `report_delivery(report_id,accountant_id,delivered_at,ack_at,processing_state,reason)`.
- `shift(id,group_id,employee_id,site,start_at,end_at,status)`; `shift_handover(shift_from,shift_to,outgoing_id,incoming_id,confirmed_out_at,confirmed_in_at,checklist_json,exceptions_json)`.
- `vehicle(id,status,documents_valid_through,safety_blocked_at)`; `vehicle_booking(id,vehicle_id,driver_id,start_at,end_at,buffer,approved_by,status)`; `journey_log(booking_id,actual_depart,actual_return,odo_start,odo_end,costs_json)`; `vehicle_inspection`, `vehicle_incident`.
- `notification(id,recipient_id,priority,channel,delivery_status,read_at,confirmed_at,dedupe_key)`; `import_batch(id,sha256,validation_report,status,approved_by)`; `audit_event(id,actor,action,entity,entity_id,before_hash,after_hash,at,context)` append-only.

## Giới hạn thời gian
UTC lưu trong DB; UI dùng giờ VN. Kỳ KPI là tháng local; tháng ghi nhận theo quyết định kỳ phù hợp per task, không gán bừa theo assignedAt. Thay đổi month attribution ở task đã accepted/locked đòi approval và ledger reallocation.

## Constraints bắt buộc
Unique idempotency keys cho approve/accept/import/publish; protected FK + soft retire catalog, transaction + optimistic concurrency version; không user xóa audit; file metadata private + signed URL; booking exact overlapping intervals PostgreSQL exclusion constraint nếu dùng Postgres (hoặc transaction-level lock trên vehicle). SQL reference nằm `03_KY_THUAT/03_SCHEMA_REFERENCE.sql`.
