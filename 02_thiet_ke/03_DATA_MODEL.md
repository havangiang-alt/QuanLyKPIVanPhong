# THIẾT KẾ CƠ SỞ DỮ LIỆU VÀ VÒNG ĐỜI DỮ LIỆU

Mục đích: cung cấp mô hình chuẩn hóa, truy vết được, mở rộng khi bổ sung phòng ban và địa điểm. Tệp DDL tham khảo ở `03_ky_thuat/03_DATABASE_POSTGRES.sql`. Khi Claude chọn Prisma/Drizzle phải sinh migration tương đương và giải thích những khác biệt.

## A. Nhóm bảng

### A1. Tài khoản và cơ cấu
- `departments(id, code, name, active)`: seed chính xác `HC, LT, TV, BEP, BV`.
- `employees(id, employee_code, full_name, birth_date nullable, phone nullable, email nullable, job_title, department_id, employment_status)`: seed 21 người; ngày sinh NULL nếu nguồn không có.
- `users(id, employee_id nullable, login, password_hash, active, force_password_change_at_next_login, last_login_at)`: mỗi người có thể chưa có tài khoản; login là duy nhất.
- `user_roles(user_id, role_key, ...)`: 4 role; `user_department_scopes(user_id, department_id, effective_from/to)` cho người phụ trách nhiều bộ phận.

### A2. Danh mục/chính sách và mục tiêu
- `jobs(id, code UNIQUE, department_id, category, active)` là danh tính mã bền vững; `job_versions(id, job_id, version_number, name, description, complexity, unit, base_point_factor, acceptance_criteria, evidence_guide, exclusions, eligible_positions, approval_status, effective_month, approved_by, approved_at)` **bất biến sau khi phê duyệt/sử dụng**.
- `kpi_policies(id, version, effective_month, base_point_factor, scale_factors JSON, acceptance_rates JSON, bonus_cap, penalty_cap, A_min, B_min, approval_status, approver)`; mỗi kỳ dùng duy nhất một phiên bản được duyệt.
- `target_defaults(id, scope_type=DEPARTMENT/POSITION, department_id, position_name nullable, monthly_points, effective_month, ...)`: chỉ chứa giá trị do người có quyền nhập.
- `employee_month_targets(id, employee_id, month, monthly_points, derived_from_default_id nullable, version, approval_status, approved_by, approved_at, reason)`: duy nhất phiên bản có hiệu lực người-tháng. Một kỳ lưu snapshot, không tự sửa khi mặc định thay đổi.

### A3. Công việc, minh chứng và nghiệm thu
- `work_plans(id, department_id, week_start, status, created_by, published_at)`: phiên bản kế hoạch tuần ISO.
- `work_packages(id, work_plan_id nullable, department_id, job_version_id, title, expected_output, unit_quantity, scale_factor, package_points_snapshot, start_at, due_at, performance_month, area_shift_key nullable, status, created_by, cancellation_reason nullable, ...)`.
- `task_assignments(id, package_id, employee_id, allocation_share, assigned_points_snapshot, status, acknowledged_at)`: cùng gói nhiều người, tổng share=1 (kiểm tra transaction/service).
- `task_progress(id, assignment_id, user_id, status_before/after, note, created_at)`; `evidence_files(id, assignment_id, object_key, original_name, mime, size_bytes, sha256, uploaded_by, visibility, uploaded_at)` private.
- `task_reviews(id, assignment_id, rate, awarded_points_snapshot, comment, reviewer_id, decision, reviewed_at, supersedes_review_id nullable)`; nếu điều chỉnh thì tạo review mới (phiên bản), không ghi đè.

### A4. Phản hồi, điểm tháng, báo cáo
- `appeals(id, employee_id, assignment_id nullable, monthly_evaluation_id nullable, reason, status, response, decision, decided_by, timestamps)`: kiểm tra sở hữu và quyền.
- `exceptions(id, employee_id, month, package_id nullable, type, reason, proposed_resolution, leader_decision, approval_status, approved_by, timestamps)`.
- `score_adjustments(id, employee_id, month, type=BONUS/PENALTY, amount, reason, source_case_id nullable, approved_by, approval_status)`: chỉ hợp lệ khi duyệt, tránh cộng trùng.
- `monthly_report_versions(id, department_id, month, version, status, submitted_by, approved_by, locked_at, policy_version_id, immutable_payload JSON, hash)`.
- `monthly_employee_scores(id, report_version_id, employee_id, target_snapshot, assigned_sum, awarded_sum, bonus_applied, penalty_applied, final_kpi, grade, has_blockers, calculation_details JSON)`: snapshot lần phát hành.
- `report_exports(id, report_version_id, format, storage_key, hash_sha256, exported_by, exported_at)`.
- `audit_events(id, actor_id, entity_type, entity_id, action, old_data JSON, new_data JSON, reason nullable, at, request_id)`; append-only.
- `notifications`, `idempotency_records` bảo đảm vận hành.

## B. ERD (rút gọn, sinh từ tên bảng logic)

```mermaid
erDiagram
  departments ||--o{ employees : has
  employees ||--o| users : login
  users ||--o{ user_roles : grants
  users ||--o{ user_department_scopes : manages
  departments ||--o{ jobs : contains
  jobs ||--|{ job_versions : versioned
  departments ||--o{ work_plans : plans
  work_plans ||--o{ work_packages : groups
  job_versions ||--o{ work_packages : snapshot_source
  work_packages ||--|{ task_assignments : assigned_to
  employees ||--o{ task_assignments : performs
  task_assignments ||--o{ task_progress : progresses
  task_assignments ||--o{ task_reviews : assessed
  task_assignments ||--o{ evidence_files : evidence
  employees ||--o{ employee_month_targets : targets
  employees ||--o{ appeals : disputes
  employees ||--o{ score_adjustments : adjustments
  departments ||--o{ monthly_report_versions : releases
  monthly_report_versions ||--|{ monthly_employee_scores : results
  employees ||--o{ monthly_employee_scores : scored
  kpi_policies ||--o{ monthly_report_versions : governed_by
```

## C. Ràng buộc nghiệp vụ và khóa
1. `job.code` duy nhất trên toàn hệ thống; một job thuộc đúng một department; mã Hành chính có thể có nhóm con riêng nhưng vẫn thuộc HC.
2. `job_versions` đã có nhiệm vụ tham chiếu không được sửa nội dung trọng yếu; tăng `version_number`, `effective_from_month` để thay đổi về sau.
3. `work_packages.package_points_snapshot = D×policy.factor×U×Q` tại lúc công bố; lưu `D_snapshot`, `unit_snapshot` và `policy_snapshot` để công thức không hồi tố.
4. Tổng tỷ phần `task_assignments` của một `package_id` có trạng thái PUBLISHED phải bằng 1 (có transaction + row lock). Người tham gia thuộc đúng bộ phận hoặc có quyết định kiêm nhiệm.
5. `task_reviews` lưu phiên bản và chỉ một review “current” cho mỗi assignment. Tính A_i từ **review hợp lệ hiện hành**, không cộng các lần review cũ.
6. `employee_month_targets` có nhiều version nhưng chỉ một APPROVED_EFFECTIVE/người/tháng; `T>0` khi phê duyệt. Có unique partial index.
7. `monthly_employee_scores` là snapshot bất biến; nếu có sửa sau khóa tạo report version N+1 và báo bản cũ được thay thế.
8. `users` không được xóa cứng khi có quan hệ công việc; `employees` có mã duy nhất và nghỉ việc thì `INACTIVE`, lịch sử giữ nguyên.
9. Ngăn trùng gói/ca: mỗi package có `work_week_start`, `area_shift_key`, `scope_hash`, `performance_month`; cảnh báo hoặc unique rules khi nhập công việc định kỳ để tránh hai người cùng tính toàn điểm cho một ca/trách nhiệm.
10. Tạo/chốt KPI phải dùng DB transaction ở isolation phù hợp, lock kỳ và kiểm tra phiên bản (`optimistic lock`) chống hai quản lý cùng phê duyệt/sửa.

## D. Migrations, seed và phiên bản

- Migration tạo schema trước, seed departments, 64 jobs+job_versions theo tệp `seed/public/jobs_64.json` (kiểm tra 30/9/6/9/10), policy version DRAFT theo `seed/public/kpi_policy_draft.json`. Có **26 job nguồn kế thừa đã chốt**, **38 job `DRAFT`**. Cần trang rà soát duyệt trước sử dụng chính thức.
- 21 nhân sự: import từ `seed/private/employees_21_from_source.csv`, kiểm tra mã NV001..NV021; không tự tạo mật khẩu. Phone/email có trong CSV từ tệp nguồn, phải hạn chế truy cập. DOB trống.
- Phần mềm phải hiển thị cảnh báo khi data nguồn chưa quyết định ngày bắt đầu, người phê duyệt, T cá nhân hoặc quy tắc vi phạm nghiêm trọng.
- Điểm `A_min`/`B_min` và phương pháp ghi điểm theo kỳ đều được snapshot vào report để 12 tháng sau vẫn tái dựng kết quả.

## E. Ví dụ JSON snapshot

```json
{
  "employeeCode": "NV-DEMO-001",
  "performanceMonth": "2027-01",
  "catalogVersion": 1,
  "jobCode": "SK.02",
  "complexity": "4",
  "baseMultiplier": "2",
  "unitQuantity": "1",
  "scaleFactor": "1.5",
  "allocationShare": "1",
  "assignedPoints": "12.00",
  "acceptanceRate": "0.70",
  "awardedPoints": "8.40",
  "isSyntheticExample": true
}
```

**Không suy diễn** rằng nhân viên thực tế NV001 phụ trách mã này; JSON trên chỉ minh họa mô hình.
