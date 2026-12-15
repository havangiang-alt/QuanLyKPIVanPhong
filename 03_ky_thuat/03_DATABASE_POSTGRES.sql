-- KPI KHỐI VĂN PHÒNG 5 BỘ PHẬN - SCHEMA THAM KHẢO CHO CLAUDE CODE
-- Chưa phải migration đã chạy. Tạo migration qua ORM và bổ sung transaction/trigger đảm bảo tính bất biến.
-- Không chứa dữ liệu cá nhân thật; seed riêng.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE departments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code varchar(12) NOT NULL UNIQUE,
 name varchar(120) NOT NULL,
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE employees (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_code varchar(30) NOT NULL UNIQUE,
 full_name varchar(200) NOT NULL,
 birth_date date NULL,
 phone varchar(35) NULL,
 email varchar(320) NULL,
 job_title varchar(150) NOT NULL,
 department_id uuid NOT NULL REFERENCES departments(id),
 employment_status varchar(25) NOT NULL DEFAULT 'ACTIVE' CHECK (employment_status IN ('ACTIVE','INACTIVE','LEAVE')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_employees_department ON employees(department_id,employment_status);
CREATE TABLE app_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid UNIQUE NULL REFERENCES employees(id),
 login varchar(320) NOT NULL UNIQUE,
 password_hash text NOT NULL,
 is_active boolean NOT NULL DEFAULT false,
 force_password_change boolean NOT NULL DEFAULT true,
 last_login_at timestamptz NULL,
 password_changed_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE user_roles (
 user_id uuid NOT NULL REFERENCES app_users(id),
 role_key varchar(32) NOT NULL CHECK (role_key IN ('SYSTEM_ADMIN','COMPANY_LEADER','DEPARTMENT_MANAGER','EMPLOYEE')),
 assigned_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,role_key)
);
CREATE TABLE user_department_scopes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES app_users(id),
 department_id uuid NOT NULL REFERENCES departments(id),
 effective_from date NOT NULL DEFAULT CURRENT_DATE,
 effective_until date NULL,
 UNIQUE (user_id,department_id,effective_from),
 CHECK (effective_until IS NULL OR effective_until>=effective_from)
);

CREATE TABLE jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code varchar(30) NOT NULL UNIQUE,
 department_id uuid NOT NULL REFERENCES departments(id),
 category varchar(120) NOT NULL,
 is_archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE job_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 job_id uuid NOT NULL REFERENCES jobs(id),
 version_no int NOT NULL CHECK(version_no>=1),
 name varchar(300) NOT NULL,
 component_description text NOT NULL,
 unit varchar(150) NOT NULL,
 nature varchar(150),
 complexity smallint NOT NULL CHECK(complexity BETWEEN 1 AND 5),
 point_factor numeric(8,4) NOT NULL DEFAULT 2 CHECK(point_factor>0),
 acceptance_criteria text,
 evidence_guide text,
 exclusions text,
 eligible_positions text,
 source_status text,
 approval_state varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK (approval_state IN ('DRAFT','PROPOSED','APPROVED','ARCHIVED')),
 effective_from_month varchar(7) NULL CHECK(effective_from_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 approved_by uuid NULL REFERENCES app_users(id),
 approved_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(job_id,version_no)
);
CREATE INDEX idx_job_versions_status ON job_versions(approval_state,effective_from_month);

CREATE TABLE kpi_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 policy_code varchar(100) NOT NULL,
 version_no integer NOT NULL CHECK(version_no>=1),
 effective_from_month varchar(7),
 point_factor numeric(8,4) NOT NULL DEFAULT 2 CHECK(point_factor>0),
 scale_factors jsonb NOT NULL DEFAULT '[1,1.5,2]'::jsonb,
 acceptance_rates jsonb NOT NULL DEFAULT '[0,0.5,0.7,1]'::jsonb,
 a_min numeric(12,4) NOT NULL DEFAULT 95,
 b_min numeric(12,4) NOT NULL DEFAULT 80,
 bonus_cap numeric(10,3) NOT NULL DEFAULT 10,
 penalty_cap numeric(10,3) NOT NULL DEFAULT 15,
 approval_state varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK(approval_state IN ('DRAFT','PROPOSED','APPROVED','RETIRED')),
 approved_by uuid NULL REFERENCES app_users(id),
 approved_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(policy_code,version_no),
 CHECK(a_min>b_min AND b_min>=0),
 CHECK(bonus_cap>=0 AND penalty_cap>=0)
);
CREATE TABLE target_defaults (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 scope_type varchar(20) NOT NULL CHECK(scope_type IN ('DEPARTMENT','POSITION')),
 department_id uuid NOT NULL REFERENCES departments(id),
 position_name varchar(160),
 monthly_points numeric(14,4) NOT NULL CHECK(monthly_points>0),
 effective_from_month varchar(7) NOT NULL,
 status varchar(15) NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','APPROVED','RETIRED')),
 approved_by uuid NULL REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE employee_month_targets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid NOT NULL REFERENCES employees(id),
 performance_month varchar(7) NOT NULL CHECK(performance_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 version_no int NOT NULL DEFAULT 1,
 monthly_points numeric(14,4) NOT NULL CHECK(monthly_points>0),
 derived_from_default_id uuid NULL REFERENCES target_defaults(id),
 approval_state varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK(approval_state IN ('DRAFT','PROPOSED','APPROVED','RETIRED')),
 reason text,
 approved_by uuid NULL REFERENCES app_users(id),
 approved_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(employee_id,performance_month,version_no)
);
CREATE UNIQUE INDEX uq_effective_target ON employee_month_targets(employee_id,performance_month) WHERE approval_state='APPROVED';

CREATE TABLE work_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 department_id uuid NOT NULL REFERENCES departments(id),
 week_start date NOT NULL,
 status varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PUBLISHED','CANCELLED')),
 created_by uuid NOT NULL REFERENCES app_users(id),
 published_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(department_id,week_start)
);
CREATE TABLE work_packages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 work_plan_id uuid NULL REFERENCES work_plans(id),
 department_id uuid NOT NULL REFERENCES departments(id),
 job_version_id uuid NOT NULL REFERENCES job_versions(id),
 title varchar(400) NOT NULL,
 expected_output text NOT NULL,
 acceptance_checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
 work_week_start date NOT NULL,
 start_at timestamptz NOT NULL,
 due_at timestamptz NOT NULL,
 performance_month varchar(7) NOT NULL CHECK(performance_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 unit_quantity numeric(12,4) NOT NULL CHECK(unit_quantity>0),
 scale_factor numeric(6,2) NOT NULL CHECK(scale_factor IN (1,1.5,2)),
 scale_reason text,
 complexity_snapshot smallint NOT NULL CHECK(complexity_snapshot BETWEEN 1 AND 5),
 point_factor_snapshot numeric(8,4) NOT NULL CHECK(point_factor_snapshot>0),
 base_points_snapshot numeric(12,4) NOT NULL CHECK(base_points_snapshot>0),
 total_points_snapshot numeric(18,6) NOT NULL CHECK(total_points_snapshot>=0),
 unit_snapshot varchar(150) NOT NULL,
 scope_key varchar(250),
 priority varchar(12) NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('LOW','NORMAL','HIGH','URGENT')),
 status varchar(30) NOT NULL DEFAULT 'CHUA_THUC_HIEN' CHECK(status IN ('CHUA_THUC_HIEN','DANG_THUC_HIEN','CHO_XU_LY','TAM_DUNG','CHO_NGHIEM_THU','DA_NGHIEM_THU','DA_HUY')),
 cancellation_reason text,
 created_by uuid NOT NULL REFERENCES app_users(id),
 cancelled_by uuid NULL REFERENCES app_users(id),
 row_version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(due_at>=start_at)
);
CREATE INDEX idx_packages_dept_month ON work_packages(department_id,performance_month,status);
CREATE INDEX idx_packages_week ON work_packages(work_week_start,department_id);
CREATE TABLE task_assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 work_package_id uuid NOT NULL REFERENCES work_packages(id),
 employee_id uuid NOT NULL REFERENCES employees(id),
 allocation_share numeric(10,6) NOT NULL CHECK(allocation_share>0 AND allocation_share<=1),
 assigned_points_snapshot numeric(18,6) NOT NULL CHECK(assigned_points_snapshot>=0),
 progress_status varchar(30) NOT NULL DEFAULT 'CHUA_THUC_HIEN' CHECK(progress_status IN ('CHUA_THUC_HIEN','DANG_THUC_HIEN','CHO_XU_LY','TAM_DUNG','CHO_NGHIEM_THU','DA_NGHIEM_THU','DA_HUY')),
 acknowledged_at timestamptz,
 current_review_id uuid NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(work_package_id,employee_id)
);
CREATE INDEX idx_assignments_employee ON task_assignments(employee_id,progress_status);
CREATE TABLE task_progress (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES task_assignments(id),
 actor_id uuid NOT NULL REFERENCES app_users(id),
 old_status varchar(30),
 new_status varchar(30),
 note text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE evidence_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES task_assignments(id),
 object_key text NOT NULL UNIQUE,
 original_name varchar(350) NOT NULL,
 media_type varchar(140) NOT NULL,
 byte_size bigint NOT NULL CHECK(byte_size>0),
 sha256 char(64) NOT NULL,
 uploaded_by uuid NOT NULL REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE task_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES task_assignments(id),
 review_version int NOT NULL CHECK(review_version>=1),
 outcome varchar(20) NOT NULL CHECK(outcome IN ('ACCEPT','RETURN_FOR_REVISION')),
 acceptance_rate numeric(4,2) CHECK(acceptance_rate IN (0,0.5,0.7,1)),
 awarded_points_snapshot numeric(18,6) NOT NULL DEFAULT 0 CHECK(awarded_points_snapshot>=0),
 comment text,
 reviewed_by uuid NOT NULL REFERENCES app_users(id),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 supersedes_review_id uuid NULL REFERENCES task_reviews(id),
 UNIQUE(assignment_id,review_version),
 CHECK ((outcome='ACCEPT' AND acceptance_rate IS NOT NULL) OR (outcome='RETURN_FOR_REVISION' AND acceptance_rate IS NULL))
);
-- Add optional FK after both tables exist.
ALTER TABLE task_assignments ADD CONSTRAINT fk_assignment_current_review FOREIGN KEY(current_review_id) REFERENCES task_reviews(id);

CREATE TABLE exceptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid NOT NULL REFERENCES employees(id),
 performance_month varchar(7) NOT NULL,
 work_package_id uuid NULL REFERENCES work_packages(id),
 exception_type varchar(80) NOT NULL,
 reason text NOT NULL,
 proposed_resolution text,
 leader_decision text,
 approval_status varchar(25) NOT NULL DEFAULT 'OPEN' CHECK(approval_status IN ('OPEN','PROPOSED','APPROVED','REJECTED','CLOSED')),
 requested_by uuid NOT NULL REFERENCES app_users(id),
 decided_by uuid NULL REFERENCES app_users(id),
 decided_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE score_adjustments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid NOT NULL REFERENCES employees(id),
 performance_month varchar(7) NOT NULL,
 adjustment_kind varchar(15) NOT NULL CHECK(adjustment_kind IN ('BONUS','PENALTY')),
 amount numeric(10,3) NOT NULL CHECK(amount>0),
 reason text NOT NULL,
 source_ref text,
 approval_status varchar(20) NOT NULL DEFAULT 'PROPOSED' CHECK(approval_status IN ('PROPOSED','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL REFERENCES app_users(id),
 approved_by uuid NULL REFERENCES app_users(id),
 approved_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE monthly_report_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 department_id uuid NOT NULL REFERENCES departments(id),
 performance_month varchar(7) NOT NULL,
 report_version int NOT NULL CHECK(report_version>=1),
 status varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','LOCKED','SUPERSEDED')),
 policy_id uuid NOT NULL REFERENCES kpi_policies(id),
 submitted_by uuid NULL REFERENCES app_users(id),
 submitted_at timestamptz NULL,
 approved_by uuid NULL REFERENCES app_users(id),
 approved_at timestamptz NULL,
 locked_at timestamptz NULL,
 replaces_report_id uuid NULL REFERENCES monthly_report_versions(id),
 report_payload jsonb,
 report_sha256 char(64),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(department_id,performance_month,report_version)
);
CREATE TABLE monthly_employee_scores (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 report_version_id uuid NOT NULL REFERENCES monthly_report_versions(id),
 employee_id uuid NOT NULL REFERENCES employees(id),
 target_snapshot numeric(14,4) NOT NULL CHECK(target_snapshot>0),
 assigned_points numeric(18,6) NOT NULL,
 awarded_points numeric(18,6) NOT NULL,
 bonus_points numeric(12,4) NOT NULL DEFAULT 0,
 penalty_points numeric(12,4) NOT NULL DEFAULT 0,
 final_kpi numeric(18,6) NOT NULL CHECK(final_kpi>=0),
 grade char(1) NOT NULL CHECK(grade IN ('A','B','C')),
 policy_thresholds_snapshot jsonb NOT NULL,
 details_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(report_version_id,employee_id)
);
CREATE TABLE appeals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid NOT NULL REFERENCES employees(id),
 assignment_id uuid NULL REFERENCES task_assignments(id),
 monthly_score_id uuid NULL REFERENCES monthly_employee_scores(id),
 reason text NOT NULL,
 status varchar(20) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESPONDED','ESCALATED','DECIDED','REJECTED','RESOLVED')),
 response_text text,
 decision_text text,
 decided_by uuid NULL REFERENCES app_users(id),
 decided_at timestamptz NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(assignment_id IS NOT NULL OR monthly_score_id IS NOT NULL)
);
CREATE TABLE report_exports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 report_version_id uuid NOT NULL REFERENCES monthly_report_versions(id),
 export_format varchar(8) NOT NULL CHECK(export_format IN ('PDF','XLSX','CSV')),
 storage_key text NOT NULL,
 sha256 char(64) NOT NULL,
 exported_by uuid NOT NULL REFERENCES app_users(id),
 exported_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NULL REFERENCES app_users(id),
 entity_type varchar(80) NOT NULL,
 entity_id uuid,
 action varchar(90) NOT NULL,
 old_data jsonb,
 new_data jsonb,
 reason text,
 request_id varchar(120),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_events(entity_type,entity_id,created_at);
CREATE TABLE notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES app_users(id),
 type varchar(80) NOT NULL,
 title varchar(300) NOT NULL,
 body text,
 target_url text,
 read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE idempotency_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES app_users(id),
 idempotency_key varchar(180) NOT NULL,
 request_hash varchar(64) NOT NULL,
 response_body jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(actor_id,idempotency_key)
);

-- CÁC BẤT BIẾN CẦN BỔ SUNG TRONG SERVICE/MIGRATION:
-- 1. Kiểm tra tổng allocation_share = 1 chính xác khi PUBLISH (cross-row, không thể CHECK đơn giản).
-- 2. Sau khi dùng, không UPDATE/DELETE job_versions APPROVED, task_reviews cũ, monthly_scores/report LOCKED, audit_events.
-- 3. Thay vì hard-delete user/employee/job: soft archive; ghi audit trên mọi lệnh thay đổi nhạy cảm.
-- 4. Khi approve-lock: khoá hàng tháng + transaction, tính score snapshot và report hash; ngăn race condition.
-- 5. Ràng buộc current_review_id trỏ đến review cùng assignment (service validation/trigger).
-- 6. Xuất bản người thật chỉ khi có 64 mã hợp lệ theo cấu hình, target đã duyệt, người ký duyệt được phân quyền.
