# WORKFLOWS / STATE MACHINES / NGOẠI LỆ
## 1. Weekly planning
`DRAFT -> SUBMITTED -> APPROVED -> ACTIVE -> RESULT_SUBMITTED -> ACCEPTED|RETURNED -> CLOSED` là **đề xuất trạng thái logic**; giữ enum repo nếu tương đương; CANCELED và SUSPENDED là nhánh có reason. HC/NS/LX đề xuất theo tuần, head duyệt; 4 nhóm khác sinh draft hàng tuần (Sat pm đề xuất), duyệt trước Mon 08:00 (configurable). Phát sinh khẩn được giao trực tiếp theo quyền, đăng ký hồi tố trong tuần phải có actor/time; ngoại lệ sau khóa leadership.

**Task multiweek:** giữ nguyên task id và tháng phân bổ điểm; relation `task_week_visibility` hiển thị ở vùng carryover mà không tạo task mới. Trạng thái và deadline phản ánh lịch sử quyết định. Khi task có milestones độc lập, tổng points không vượt pool phê duyệt.

## 2. Submission / acceptance
Chứng cứ có thể file/link/record hệ thống/manager attestation; validate file access. Criteria per code có trọng số và critical. `SUBMITTED -> ACCEPTED` với grade 100/70/50/0 và lý do; `SUBMITTED -> RETURNED -> RESUBMITTED`. Reaccept cập nhật số điểm ròng; audit snapshots mọi lần. Nếu sau locked month → workflow leadership approved correction + report Vn+1.

## 3. Recurring and inspections
Shift occurrence được sinh theo lịch ca versioned, phát sinh trước thời điểm vận hành; recurring auto-accept chỉ khi no-exception threshold và catalog-approved. Inspector không được tự nghiệm thu task của mình và không có authority sửa KPI người khác. Phát hiện vi phạm → remediation request deadline/evidence/escalation; sửa lỗi chính mình không mint task points; root cause và improvement tracked.

## 4. Car operations
Vehicle booking draft→approved→dispatched→returned/closed; hard conflict overlapping exact trip time; buffer conflict review by head with reason; expired required docs or unresolved serious safety incident blocks dispatch. Journey actual end/time/odometer update log, cost attachments optional. Ordinary trips roll to one weekly driver task LX.01; extraordinary separately approved LX.02, exclude it from LX.01 aggregate. Maintenance alert creates suggested task, no automatic scoring. Record trip = operational record, not intrinsically KPI.

## 5. Guard handover and shifts
Shift assignment from approved rota with person+time+site; no overlaps unjustified; `handover` outgoing+incoming confirmation with deviations and timestamps, unresolved exceptions escalated. Missing confirmation cannot be silently marked completed. Replace staff in shift with audit+head approval.

## 6. Close report
MONTH: `OPEN -> RECONCILING -> HEAD_VERIFIED -> LEADERSHIP_APPROVED -> LOCKED`; report `DRAFT -> OFFICIAL_Vn -> SUPERSEDED_BY_Vn+1` (immutable content). Accounting report delivery sent only after approval; acknowledges **each** version, selects NOT_PROCESSED/PROCESSING/PROCESSED/NO_ADJUSTMENT with reason where appropriate. If V2 changes data already used for salary, flag; no direct payroll edits. If late change before lock, regular approvals; after lock, change-request→leadership approve→ledger adjustment→new official report version→accountant must reacknowledge. Never overwrite old report.

## 7. Transfer/leave/shift changes
Mid-month transfer: separate effective group slices, target prorated by eligible work time and approval; snapshot all history. Valid full-month absence `NOT_EVALUATED_VALID_ABSENCE`. Exit revokes login quickly independently of final KPI; unsettled tasks reassigned/closed with evidence; no fake zero. Overtime earns actual accepted output but no automatic target increase; pay OT outside KPI.

## 8. Notifications
Classification normal/important/urgent, in-app mandatory, browser permission optional, email when configured, aggregate duplicates, recorded sent/read/confirmed separately. Safety messages must route to responsible person; acknowledgement != resolved incident. Urgent reassignments can have required confirmation; do not assume browser push delivered.
