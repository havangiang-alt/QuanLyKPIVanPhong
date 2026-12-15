CREATE TABLE "app_settings" (
	"key" varchar(60) PRIMARY KEY NOT NULL,
	"value" jsonb,
	"pending_value" jsonb,
	"proposed_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appeals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(30) NOT NULL,
	"employee_id" uuid NOT NULL,
	"assignment_id" uuid,
	"review_id" uuid,
	"monthly_score_id" uuid,
	"performance_month" varchar(7) NOT NULL,
	"reason" text NOT NULL,
	"status" varchar(20) DEFAULT 'OPEN' NOT NULL,
	"response_text" text,
	"responded_by" uuid,
	"responded_at" timestamp with time zone,
	"escalation_reason" text,
	"decision_text" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appeals_code_unique" UNIQUE("code"),
	CONSTRAINT "appeals_target_ck" CHECK (num_nonnulls("appeals"."assignment_id", "appeals"."monthly_score_id") = 1),
	CONSTRAINT "appeals_status_ck" CHECK ("appeals"."status" IN ('OPEN','RESPONDED','ESCALATED','DECIDED','REJECTED','RESOLVED'))
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"actor_label" varchar(200),
	"entity_type" varchar(60) NOT NULL,
	"entity_id" uuid,
	"department_id" uuid,
	"action" varchar(60) NOT NULL,
	"old_data" jsonb,
	"new_data" jsonb,
	"reason" text,
	"request_id" varchar(60),
	"ip" varchar(64),
	"user_agent" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(12) NOT NULL,
	"name" varchar(120) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departments_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "employee_month_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"performance_month" varchar(7) NOT NULL,
	"version_no" integer NOT NULL,
	"monthly_points" numeric(14, 4) NOT NULL,
	"derived_from_default_id" uuid,
	"approval_state" varchar(20) DEFAULT 'PROPOSED' NOT NULL,
	"reason" text,
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_month_targets_employeeId_performanceMonth_versionNo_unique" UNIQUE("employee_id","performance_month","version_no"),
	CONSTRAINT "targets_points_ck" CHECK ("employee_month_targets"."monthly_points" > 0),
	CONSTRAINT "targets_month_ck" CHECK ("employee_month_targets"."performance_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "targets_approver_ck" CHECK ("employee_month_targets"."approval_state" <> 'APPROVED' OR "employee_month_targets"."approved_by" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_code" varchar(30) NOT NULL,
	"full_name" varchar(200) NOT NULL,
	"birth_date" date,
	"phone" varchar(35),
	"email" varchar(320),
	"job_title" varchar(150) NOT NULL,
	"department_id" uuid NOT NULL,
	"employment_status" varchar(25) DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_employeeCode_unique" UNIQUE("employee_code"),
	CONSTRAINT "employees_status_ck" CHECK ("employees"."employment_status" IN ('ACTIVE','LEAVE','INACTIVE'))
);
--> statement-breakpoint
CREATE TABLE "evidence_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"original_name" varchar(350) NOT NULL,
	"media_type" varchar(140) NOT NULL,
	"byte_size" bigint NOT NULL,
	"sha256" char(64),
	"status" varchar(12) DEFAULT 'PENDING' NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_files_objectKey_unique" UNIQUE("object_key"),
	CONSTRAINT "evidence_size_ck" CHECK ("evidence_files"."byte_size" > 0)
);
--> statement-breakpoint
CREATE TABLE "idempotency_records" (
	"actor_id" uuid NOT NULL,
	"idempotency_key" varchar(180) NOT NULL,
	"request_hash" char(64) NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_records_actor_id_idempotency_key_pk" PRIMARY KEY("actor_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "job_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"name" varchar(300) NOT NULL,
	"component_description" text NOT NULL,
	"unit" varchar(150) NOT NULL,
	"nature" varchar(150),
	"complexity" smallint NOT NULL,
	"acceptance_criteria" text,
	"evidence_guide" text,
	"exclusions" text,
	"eligible_positions" text,
	"source_status" text,
	"scope_confirmed" boolean DEFAULT false NOT NULL,
	"change_reason" text,
	"approval_state" varchar(20) DEFAULT 'DRAFT' NOT NULL,
	"effective_from_month" varchar(7),
	"created_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_versions_jobId_versionNo_unique" UNIQUE("job_id","version_no"),
	CONSTRAINT "job_versions_complexity_ck" CHECK ("job_versions"."complexity" BETWEEN 1 AND 5),
	CONSTRAINT "job_versions_state_ck" CHECK ("job_versions"."approval_state" IN ('DRAFT','PROPOSED','APPROVED','REJECTED','RETIRED','ARCHIVED')),
	CONSTRAINT "job_versions_month_ck" CHECK ("job_versions"."effective_from_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(30) NOT NULL,
	"department_id" uuid NOT NULL,
	"category" varchar(120) NOT NULL,
	"source_order" integer,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"performance_month" varchar(7) NOT NULL,
	"work_package_id" uuid,
	"exception_type" varchar(40) NOT NULL,
	"reason" text NOT NULL,
	"proposed_resolution" text,
	"status" varchar(12) DEFAULT 'OPEN' NOT NULL,
	"resolution" varchar(20),
	"decision_text" text,
	"old_target" numeric(14, 4),
	"new_target" numeric(14, 4),
	"assigned_points_at_decision" numeric(18, 6),
	"requested_by" uuid NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exceptions_type_ck" CHECK ("exceptions"."exception_type" IN ('WORKLOAD_SHORTAGE','VALID_LEAVE','SYSTEM_ERROR','SCHEDULE_CHANGE','TASK_CANCELLED','OTHER')),
	CONSTRAINT "exceptions_status_ck" CHECK ("exceptions"."status" IN ('OPEN','APPROVED','REJECTED')),
	CONSTRAINT "exceptions_decided_ck" CHECK ("exceptions"."status" = 'OPEN' OR ("exceptions"."decided_by" IS NOT NULL AND "exceptions"."decision_text" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "kpi_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"policy_code" varchar(100) NOT NULL,
	"version_no" integer NOT NULL,
	"name" varchar(200) NOT NULL,
	"effective_from_month" varchar(7),
	"point_factor" numeric(8, 4) NOT NULL,
	"scale_factors" jsonb NOT NULL,
	"acceptance_rates" jsonb NOT NULL,
	"a_min" numeric(12, 4) NOT NULL,
	"b_min" numeric(12, 4) NOT NULL,
	"bonus_cap" numeric(10, 3) NOT NULL,
	"penalty_cap" numeric(10, 3) NOT NULL,
	"note" text,
	"approval_state" varchar(20) DEFAULT 'DRAFT' NOT NULL,
	"created_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kpi_policies_policyCode_versionNo_unique" UNIQUE("policy_code","version_no"),
	CONSTRAINT "kpi_policies_abc_ck" CHECK ("kpi_policies"."a_min" > "kpi_policies"."b_min" AND "kpi_policies"."b_min" >= 0),
	CONSTRAINT "kpi_policies_cap_ck" CHECK ("kpi_policies"."bonus_cap" >= 0 AND "kpi_policies"."penalty_cap" >= 0 AND "kpi_policies"."point_factor" > 0),
	CONSTRAINT "kpi_policies_state_ck" CHECK ("kpi_policies"."approval_state" IN ('DRAFT','PROPOSED','APPROVED','REJECTED','RETIRED','ARCHIVED')),
	CONSTRAINT "kpi_policies_effective_ck" CHECK ("kpi_policies"."approval_state" <> 'APPROVED' OR ("kpi_policies"."effective_from_month" IS NOT NULL AND "kpi_policies"."approved_by" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "monthly_employee_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_version_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"target_snapshot" numeric(14, 4) NOT NULL,
	"assigned_points" numeric(18, 6) NOT NULL,
	"awarded_points" numeric(18, 6) NOT NULL,
	"bonus_points" numeric(12, 4) NOT NULL,
	"penalty_points" numeric(12, 4) NOT NULL,
	"final_kpi" numeric(30, 12) NOT NULL,
	"grade" char(1) NOT NULL,
	"policy_thresholds_snapshot" jsonb NOT NULL,
	"details_snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_employee_scores_reportVersionId_employeeId_unique" UNIQUE("report_version_id","employee_id"),
	CONSTRAINT "scores_target_ck" CHECK ("monthly_employee_scores"."target_snapshot" > 0 AND "monthly_employee_scores"."final_kpi" >= 0),
	CONSTRAINT "scores_grade_ck" CHECK ("monthly_employee_scores"."grade" IN ('A','B','C'))
);
--> statement-breakpoint
CREATE TABLE "monthly_report_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_code" varchar(50) NOT NULL,
	"department_id" uuid NOT NULL,
	"performance_month" varchar(7) NOT NULL,
	"report_version" integer NOT NULL,
	"status" varchar(20) DEFAULT 'DRAFT' NOT NULL,
	"policy_id" uuid,
	"manager_note" text,
	"employee_notes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"submitted_by" uuid,
	"submitted_at" timestamp with time zone,
	"returned_by" uuid,
	"returned_at" timestamp with time zone,
	"return_reason" text,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"approval_note" text,
	"locked_at" timestamp with time zone,
	"replaces_report_id" uuid,
	"revision_reason" text,
	"report_payload" jsonb,
	"report_sha256" char(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_report_versions_reportCode_unique" UNIQUE("report_code"),
	CONSTRAINT "monthly_report_versions_departmentId_performanceMonth_reportVersion_unique" UNIQUE("department_id","performance_month","report_version"),
	CONSTRAINT "reports_status_ck" CHECK ("monthly_report_versions"."status" IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','LOCKED','SUPERSEDED')),
	CONSTRAINT "reports_month_ck" CHECK ("monthly_report_versions"."performance_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "reports_locked_ck" CHECK ("monthly_report_versions"."status" NOT IN ('LOCKED','SUPERSEDED') OR ("monthly_report_versions"."approved_by" IS NOT NULL AND "monthly_report_versions"."report_payload" IS NOT NULL AND "monthly_report_versions"."report_sha256" IS NOT NULL AND "monthly_report_versions"."policy_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" varchar(60) NOT NULL,
	"title" varchar(300) NOT NULL,
	"body" text,
	"target_url" text,
	"dedupe_key" varchar(200),
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_userId_dedupeKey_unique" UNIQUE("user_id","dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "password_tokens" (
	"token_hash" char(64) PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"name" varchar(150) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "positions_departmentId_name_unique" UNIQUE("department_id","name")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" varchar(200) PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_version_id" uuid NOT NULL,
	"export_format" varchar(8) NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" char(64) NOT NULL,
	"exported_by" uuid NOT NULL,
	"exported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "score_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"performance_month" varchar(7) NOT NULL,
	"adjustment_kind" varchar(10) NOT NULL,
	"amount" numeric(10, 3) NOT NULL,
	"reason" text NOT NULL,
	"source_ref" text NOT NULL,
	"source_assignment_id" uuid,
	"status" varchar(12) DEFAULT 'PROPOSED' NOT NULL,
	"decision_note" text,
	"proposed_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adjustments_kind_ck" CHECK ("score_adjustments"."adjustment_kind" IN ('BONUS','PENALTY')),
	CONSTRAINT "adjustments_amount_ck" CHECK ("score_adjustments"."amount" > 0),
	CONSTRAINT "adjustments_status_ck" CHECK ("score_adjustments"."status" IN ('PROPOSED','APPROVED','REJECTED'))
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" char(64) PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip" varchar(64),
	"user_agent" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "target_defaults" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"position_name" varchar(150),
	"monthly_points" numeric(14, 4) NOT NULL,
	"effective_from_month" varchar(7) NOT NULL,
	"approval_state" varchar(20) DEFAULT 'PROPOSED' NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "target_defaults_points_ck" CHECK ("target_defaults"."monthly_points" > 0),
	CONSTRAINT "target_defaults_state_ck" CHECK ("target_defaults"."approval_state" IN ('DRAFT','PROPOSED','APPROVED','REJECTED','RETIRED','ARCHIVED'))
);
--> statement-breakpoint
CREATE TABLE "task_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_package_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"allocation_share" numeric(14, 12) NOT NULL,
	"assigned_points_snapshot" numeric(18, 6) NOT NULL,
	"progress_status" varchar(30) DEFAULT 'CHUA_THUC_HIEN' NOT NULL,
	"progress_percent" smallint DEFAULT 0 NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"pause_review_date" date,
	"current_review_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_assignments_workPackageId_employeeId_unique" UNIQUE("work_package_id","employee_id"),
	CONSTRAINT "assignments_share_ck" CHECK ("task_assignments"."allocation_share" > 0 AND "task_assignments"."allocation_share" <= 1),
	CONSTRAINT "assignments_points_ck" CHECK ("task_assignments"."assigned_points_snapshot" >= 0),
	CONSTRAINT "assignments_percent_ck" CHECK ("task_assignments"."progress_percent" BETWEEN 0 AND 100),
	CONSTRAINT "assignments_status_ck" CHECK ("task_assignments"."progress_status" IN ('CHUA_THUC_HIEN','DANG_THUC_HIEN','CHO_XU_LY','TAM_DUNG','CHO_NGHIEM_THU','DA_NGHIEM_THU','DA_HUY')),
	CONSTRAINT "assignments_review_ck" CHECK ("task_assignments"."progress_status" <> 'DA_NGHIEM_THU' OR "task_assignments"."current_review_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "task_progress" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid,
	"work_package_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"kind" varchar(20) NOT NULL,
	"old_status" varchar(30),
	"new_status" varchar(30),
	"percent" smallint,
	"note" text,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"submission_id" uuid,
	"review_version" integer NOT NULL,
	"outcome" varchar(20) NOT NULL,
	"acceptance_rate" numeric(5, 4),
	"awarded_points_snapshot" numeric(18, 6) DEFAULT '0' NOT NULL,
	"comment" text,
	"reviewed_by" uuid NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"supersedes_review_id" uuid,
	"appeal_id" uuid,
	CONSTRAINT "task_reviews_assignmentId_reviewVersion_unique" UNIQUE("assignment_id","review_version"),
	CONSTRAINT "reviews_rate_ck" CHECK ("task_reviews"."acceptance_rate" IS NULL OR "task_reviews"."acceptance_rate" BETWEEN 0 AND 1),
	CONSTRAINT "reviews_points_ck" CHECK ("task_reviews"."awarded_points_snapshot" >= 0),
	CONSTRAINT "reviews_outcome_ck" CHECK (("task_reviews"."outcome" = 'ACCEPT' AND "task_reviews"."acceptance_rate" IS NOT NULL) OR ("task_reviews"."outcome" = 'RETURN_FOR_REVISION' AND "task_reviews"."acceptance_rate" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "task_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"completion_note" text NOT NULL,
	"evidence_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"submitted_by" uuid NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_submissions_assignmentId_versionNo_unique" UNIQUE("assignment_id","version_no")
);
--> statement-breakpoint
CREATE TABLE "user_department_scopes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"effective_until" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scope_dates_ck" CHECK ("user_department_scopes"."effective_until" IS NULL OR "user_department_scopes"."effective_until" >= "user_department_scopes"."effective_from")
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid NOT NULL,
	"role_key" varchar(32) NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_user_id_role_key_pk" PRIMARY KEY("user_id","role_key"),
	CONSTRAINT "user_roles_ck" CHECK ("user_roles"."role_key" IN ('SYSTEM_ADMIN','COMPANY_LEADER','DEPARTMENT_MANAGER','EMPLOYEE'))
);
--> statement-breakpoint
CREATE TABLE "app_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid,
	"login" varchar(320) NOT NULL,
	"display_name" varchar(200) NOT NULL,
	"password_hash" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"force_password_change" boolean DEFAULT false NOT NULL,
	"last_login_at" timestamp with time zone,
	"password_changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_users_employeeId_unique" UNIQUE("employee_id"),
	CONSTRAINT "app_users_login_unique" UNIQUE("login")
);
--> statement-breakpoint
CREATE TABLE "work_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_plan_id" uuid,
	"template_id" uuid,
	"department_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"job_version_id" uuid NOT NULL,
	"policy_id" uuid,
	"title" varchar(400) NOT NULL,
	"expected_output" text NOT NULL,
	"acceptance_checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"manager_notes" text,
	"work_week_start" date NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"performance_month" varchar(7) NOT NULL,
	"unit_quantity" numeric(12, 4) NOT NULL,
	"scale_factor" numeric(6, 2) NOT NULL,
	"scale_reason" text,
	"complexity_snapshot" smallint NOT NULL,
	"point_factor_snapshot" numeric(8, 4) NOT NULL,
	"base_points_snapshot" numeric(12, 4) NOT NULL,
	"total_points_snapshot" numeric(18, 6) NOT NULL,
	"unit_snapshot" varchar(150) NOT NULL,
	"scope_key" varchar(250),
	"duplicate_reason" text,
	"priority" varchar(12) DEFAULT 'NORMAL' NOT NULL,
	"evidence_required" boolean DEFAULT false NOT NULL,
	"ad_hoc_reason" text,
	"publish_state" varchar(12) DEFAULT 'DRAFT' NOT NULL,
	"published_at" timestamp with time zone,
	"status" varchar(30) DEFAULT 'CHUA_THUC_HIEN' NOT NULL,
	"cancellation_kind" varchar(20),
	"cancellation_reason" text,
	"cancelled_by" uuid,
	"created_by" uuid NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "packages_status_ck" CHECK ("work_packages"."status" IN ('CHUA_THUC_HIEN','DANG_THUC_HIEN','CHO_XU_LY','TAM_DUNG','CHO_NGHIEM_THU','DA_NGHIEM_THU','DA_HUY')),
	CONSTRAINT "packages_publish_ck" CHECK ("work_packages"."publish_state" IN ('DRAFT','PUBLISHED')),
	CONSTRAINT "packages_dates_ck" CHECK ("work_packages"."due_at" >= "work_packages"."start_at"),
	CONSTRAINT "packages_month_ck" CHECK ("work_packages"."performance_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "packages_qty_ck" CHECK ("work_packages"."unit_quantity" > 0 AND "work_packages"."scale_factor" > 0),
	CONSTRAINT "packages_cancel_ck" CHECK ("work_packages"."status" <> 'DA_HUY' OR ("work_packages"."cancellation_kind" IS NOT NULL AND "work_packages"."cancellation_reason" IS NOT NULL)),
	CONSTRAINT "packages_cancel_kind_ck" CHECK ("work_packages"."cancellation_kind" IN ('OBJECTIVE','ASSIGNMENT_ERROR','EMPLOYEE_FAULT')),
	CONSTRAINT "packages_origin_ck" CHECK ("work_packages"."work_plan_id" IS NOT NULL OR "work_packages"."ad_hoc_reason" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "work_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"status" varchar(20) DEFAULT 'DRAFT' NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_plans_departmentId_weekStart_unique" UNIQUE("department_id","week_start"),
	CONSTRAINT "work_plans_monday_ck" CHECK (extract(isodow from "work_plans"."week_start") = 1),
	CONSTRAINT "work_plans_status_ck" CHECK ("work_plans"."status" IN ('DRAFT','PUBLISHED'))
);
--> statement-breakpoint
CREATE TABLE "work_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"title" varchar(400) NOT NULL,
	"expected_output" text NOT NULL,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"unit_quantity" numeric(12, 4) NOT NULL,
	"scale_factor" numeric(6, 2) NOT NULL,
	"scale_reason" text,
	"scope_key" varchar(250),
	"start_weekday" smallint NOT NULL,
	"due_weekday" smallint NOT NULL,
	"evidence_required" boolean DEFAULT false NOT NULL,
	"assignee_ids" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_templates_days_ck" CHECK ("work_templates"."start_weekday" BETWEEN 1 AND 7 AND "work_templates"."due_weekday" BETWEEN "work_templates"."start_weekday" AND 7)
);
--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_proposed_by_app_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_assignment_id_task_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_review_id_task_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."task_reviews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_monthly_score_id_monthly_employee_scores_id_fk" FOREIGN KEY ("monthly_score_id") REFERENCES "public"."monthly_employee_scores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_responded_by_app_users_id_fk" FOREIGN KEY ("responded_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_app_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_month_targets" ADD CONSTRAINT "employee_month_targets_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_month_targets" ADD CONSTRAINT "employee_month_targets_derived_from_default_id_target_defaults_id_fk" FOREIGN KEY ("derived_from_default_id") REFERENCES "public"."target_defaults"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_month_targets" ADD CONSTRAINT "employee_month_targets_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_month_targets" ADD CONSTRAINT "employee_month_targets_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_assignment_id_task_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_uploaded_by_app_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_actor_id_app_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_versions" ADD CONSTRAINT "job_versions_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_versions" ADD CONSTRAINT "job_versions_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_versions" ADD CONSTRAINT "job_versions_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_work_package_id_work_packages_id_fk" FOREIGN KEY ("work_package_id") REFERENCES "public"."work_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_requested_by_app_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_policies" ADD CONSTRAINT "kpi_policies_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_policies" ADD CONSTRAINT "kpi_policies_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ADD CONSTRAINT "monthly_employee_scores_report_version_id_monthly_report_versions_id_fk" FOREIGN KEY ("report_version_id") REFERENCES "public"."monthly_report_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ADD CONSTRAINT "monthly_employee_scores_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report_versions" ADD CONSTRAINT "monthly_report_versions_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report_versions" ADD CONSTRAINT "monthly_report_versions_policy_id_kpi_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."kpi_policies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report_versions" ADD CONSTRAINT "monthly_report_versions_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report_versions" ADD CONSTRAINT "monthly_report_versions_submitted_by_app_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report_versions" ADD CONSTRAINT "monthly_report_versions_returned_by_app_users_id_fk" FOREIGN KEY ("returned_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report_versions" ADD CONSTRAINT "monthly_report_versions_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_report_versions" ADD CONSTRAINT "monthly_report_versions_replaces_report_id_monthly_report_versions_id_fk" FOREIGN KEY ("replaces_report_id") REFERENCES "public"."monthly_report_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_tokens" ADD CONSTRAINT "password_tokens_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_tokens" ADD CONSTRAINT "password_tokens_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_report_version_id_monthly_report_versions_id_fk" FOREIGN KEY ("report_version_id") REFERENCES "public"."monthly_report_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_exported_by_app_users_id_fk" FOREIGN KEY ("exported_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_source_assignment_id_task_assignments_id_fk" FOREIGN KEY ("source_assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_proposed_by_app_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "target_defaults" ADD CONSTRAINT "target_defaults_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "target_defaults" ADD CONSTRAINT "target_defaults_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "target_defaults" ADD CONSTRAINT "target_defaults_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_work_package_id_work_packages_id_fk" FOREIGN KEY ("work_package_id") REFERENCES "public"."work_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_current_review_id_task_reviews_id_fk" FOREIGN KEY ("current_review_id") REFERENCES "public"."task_reviews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress" ADD CONSTRAINT "task_progress_assignment_id_task_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress" ADD CONSTRAINT "task_progress_work_package_id_work_packages_id_fk" FOREIGN KEY ("work_package_id") REFERENCES "public"."work_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress" ADD CONSTRAINT "task_progress_actor_id_app_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_reviews" ADD CONSTRAINT "task_reviews_assignment_id_task_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_reviews" ADD CONSTRAINT "task_reviews_submission_id_task_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."task_submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_reviews" ADD CONSTRAINT "task_reviews_reviewed_by_app_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_reviews" ADD CONSTRAINT "task_reviews_supersedes_review_id_task_reviews_id_fk" FOREIGN KEY ("supersedes_review_id") REFERENCES "public"."task_reviews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_reviews" ADD CONSTRAINT "task_reviews_appeal_id_appeals_id_fk" FOREIGN KEY ("appeal_id") REFERENCES "public"."appeals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_submissions" ADD CONSTRAINT "task_submissions_assignment_id_task_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_submissions" ADD CONSTRAINT "task_submissions_submitted_by_app_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_department_scopes" ADD CONSTRAINT "user_department_scopes_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_department_scopes" ADD CONSTRAINT "user_department_scopes_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_users" ADD CONSTRAINT "app_users_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_work_plan_id_work_plans_id_fk" FOREIGN KEY ("work_plan_id") REFERENCES "public"."work_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_template_id_work_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."work_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_job_version_id_job_versions_id_fk" FOREIGN KEY ("job_version_id") REFERENCES "public"."job_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_policy_id_kpi_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."kpi_policies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_cancelled_by_app_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "work_packages_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_plans" ADD CONSTRAINT "work_plans_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_plans" ADD CONSTRAINT "work_plans_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_templates" ADD CONSTRAINT "work_templates_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_templates" ADD CONSTRAINT "work_templates_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_templates" ADD CONSTRAINT "work_templates_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appeals_employee_id_performance_month_status_index" ON "appeals" USING btree ("employee_id","performance_month","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_open_task_appeal" ON "appeals" USING btree ("assignment_id") WHERE "appeals"."status" IN ('OPEN','RESPONDED','ESCALATED');--> statement-breakpoint
CREATE UNIQUE INDEX "uq_open_score_appeal" ON "appeals" USING btree ("monthly_score_id") WHERE "appeals"."status" IN ('OPEN','RESPONDED','ESCALATED');--> statement-breakpoint
CREATE INDEX "audit_events_entity_type_entity_id_created_at_index" ON "audit_events" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_created_at_index" ON "audit_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_events_department_id_created_at_index" ON "audit_events" USING btree ("department_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_effective_target" ON "employee_month_targets" USING btree ("employee_id","performance_month") WHERE "employee_month_targets"."approval_state" = 'APPROVED';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_pending_target" ON "employee_month_targets" USING btree ("employee_id","performance_month") WHERE "employee_month_targets"."approval_state" = 'PROPOSED';--> statement-breakpoint
CREATE INDEX "employees_department_id_employment_status_index" ON "employees" USING btree ("department_id","employment_status");--> statement-breakpoint
CREATE INDEX "evidence_files_assignment_id_index" ON "evidence_files" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "job_versions_approval_state_effective_from_month_index" ON "job_versions" USING btree ("approval_state","effective_from_month");--> statement-breakpoint
CREATE INDEX "jobs_department_id_index" ON "jobs" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "exceptions_employee_id_performance_month_status_index" ON "exceptions" USING btree ("employee_id","performance_month","status");--> statement-breakpoint
CREATE INDEX "monthly_employee_scores_employee_id_index" ON "monthly_employee_scores" USING btree ("employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_locked_report" ON "monthly_report_versions" USING btree ("department_id","performance_month") WHERE "monthly_report_versions"."status" = 'LOCKED';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_working_report" ON "monthly_report_versions" USING btree ("department_id","performance_month") WHERE "monthly_report_versions"."status" IN ('DRAFT','SUBMITTED','RETURNED');--> statement-breakpoint
CREATE INDEX "notifications_user_id_read_at_created_at_index" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "score_adjustments_employee_id_performance_month_status_index" ON "score_adjustments" USING btree ("employee_id","performance_month","status");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "task_assignments_employee_id_progress_status_index" ON "task_assignments" USING btree ("employee_id","progress_status");--> statement-breakpoint
CREATE INDEX "task_progress_work_package_id_created_at_index" ON "task_progress" USING btree ("work_package_id","created_at");--> statement-breakpoint
CREATE INDEX "user_department_scopes_user_id_index" ON "user_department_scopes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "work_packages_department_id_performance_month_status_index" ON "work_packages" USING btree ("department_id","performance_month","status");--> statement-breakpoint
CREATE INDEX "work_packages_work_week_start_department_id_index" ON "work_packages" USING btree ("work_week_start","department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_template_week" ON "work_packages" USING btree ("template_id","work_week_start") WHERE "work_packages"."status" <> 'DA_HUY';