CREATE TABLE "grade_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"effective_from_month" varchar(7) NOT NULL,
	"a_min" numeric(12, 4) NOT NULL,
	"b_min" numeric(12, 4) NOT NULL,
	"note" text,
	"approval_state" varchar(20) DEFAULT 'PROPOSED' NOT NULL,
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grade_policies_departmentId_versionNo_unique" UNIQUE("department_id","version_no"),
	CONSTRAINT "grade_policies_abc_ck" CHECK ("grade_policies"."a_min" > "grade_policies"."b_min" AND "grade_policies"."b_min" >= 0),
	CONSTRAINT "grade_policies_state_ck" CHECK ("grade_policies"."approval_state" IN ('DRAFT','PROPOSED','APPROVED','REJECTED','RETIRED','ARCHIVED')),
	CONSTRAINT "grade_policies_month_ck" CHECK ("grade_policies"."effective_from_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "group_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"effective_until" date,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_dates_ck" CHECK ("group_memberships"."effective_until" IS NULL OR "group_memberships"."effective_until" >= "group_memberships"."effective_from")
);
--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(20) NOT NULL,
	"file_sha256" char(64) NOT NULL,
	"summary" jsonb NOT NULL,
	"imported_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" varchar(40) NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "overload_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"reason" text NOT NULL,
	"status" varchar(10) DEFAULT 'OPEN' NOT NULL,
	"decision_note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "overload_status_ck" CHECK ("overload_requests"."status" IN ('OPEN','RESOLVED','DECLINED'))
);
--> statement-breakpoint
CREATE TABLE "quality_findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"inspection_id" uuid,
	"work_package_id" uuid,
	"responsible_id" uuid,
	"description" text NOT NULL,
	"severity" varchar(10) NOT NULL,
	"due_date" date,
	"status" varchar(12) DEFAULT 'OPEN' NOT NULL,
	"remediation" text,
	"root_cause" text,
	"closing_note" text,
	"reported_by" uuid NOT NULL,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "findings_status_ck" CHECK ("quality_findings"."status" IN ('OPEN','REMEDIATED','CLOSED','DISMISSED'))
);
--> statement-breakpoint
CREATE TABLE "quality_inspections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"area" varchar(250) NOT NULL,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"results" jsonb,
	"inspector_id" uuid NOT NULL,
	"planned_date" date NOT NULL,
	"status" varchar(10) DEFAULT 'PLANNED' NOT NULL,
	"note" text,
	"completed_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_version_id" uuid NOT NULL,
	"accountant_id" uuid NOT NULL,
	"acknowledged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processing_status" varchar(14) DEFAULT 'NOT_PROCESSED' NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_deliveries_reportVersionId_accountantId_unique" UNIQUE("report_version_id","accountant_id"),
	CONSTRAINT "deliveries_status_ck" CHECK ("report_deliveries"."processing_status" IN ('NOT_PROCESSED','PROCESSING','PROCESSED','NO_ADJUSTMENT'))
);
--> statement-breakpoint
CREATE TABLE "shift_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shift_id" uuid NOT NULL,
	"old_data" jsonb NOT NULL,
	"new_data" jsonb NOT NULL,
	"reason" text NOT NULL,
	"changed_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shift_handovers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_shift_id" uuid NOT NULL,
	"to_shift_id" uuid NOT NULL,
	"checklist" jsonb NOT NULL,
	"exceptions" text,
	"outgoing_by" uuid NOT NULL,
	"outgoing_at" timestamp with time zone DEFAULT now() NOT NULL,
	"incoming_by" uuid,
	"incoming_at" timestamp with time zone,
	"incoming_note" text,
	"disputed" boolean DEFAULT false NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"resolution" text,
	CONSTRAINT "shift_handovers_fromShiftId_unique" UNIQUE("from_shift_id"),
	CONSTRAINT "shift_handovers_toShiftId_unique" UNIQUE("to_shift_id"),
	CONSTRAINT "handover_people_ck" CHECK ("shift_handovers"."incoming_by" IS NULL OR "shift_handovers"."incoming_by" <> "shift_handovers"."outgoing_by"),
	CONSTRAINT "handover_confirm_ck" CHECK (("shift_handovers"."incoming_by" IS NULL) = ("shift_handovers"."incoming_at" IS NULL)),
	CONSTRAINT "handover_shift_ck" CHECK ("shift_handovers"."from_shift_id" <> "shift_handovers"."to_shift_id")
);
--> statement-breakpoint
CREATE TABLE "shift_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shift_id" uuid NOT NULL,
	"kind" varchar(10) NOT NULL,
	"severity" varchar(10),
	"content" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"resolution" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shift_logs_kind_ck" CHECK ("shift_logs"."kind" IN ('NOTE','INCIDENT') AND ("shift_logs"."kind" = 'NOTE' OR "shift_logs"."severity" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"site" varchar(200) NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" varchar(10) DEFAULT 'PLANNED' NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shifts_dates_ck" CHECK ("shifts"."end_at" > "shifts"."start_at" AND "shifts"."end_at" <= "shifts"."start_at" + interval '24 hours'),
	CONSTRAINT "shifts_status_ck" CHECK ("shifts"."status" IN ('PLANNED','CANCELLED'))
);
--> statement-breakpoint
CREATE TABLE "task_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"work_package_id" uuid NOT NULL,
	"decision_type" varchar(12) NOT NULL,
	"old_data" jsonb NOT NULL,
	"new_data" jsonb NOT NULL,
	"reason" text NOT NULL,
	"urgent_task_id" uuid,
	"overload_id" uuid,
	"decided_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"payload" jsonb NOT NULL,
	"status" varchar(12) DEFAULT 'SUBMITTED' NOT NULL,
	"decision_note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"work_package_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_proposals_workPackageId_unique" UNIQUE("work_package_id"),
	CONSTRAINT "proposals_status_ck" CHECK ("task_proposals"."status" IN ('SUBMITTED','APPROVED','REJECTED','WITHDRAWN'))
);
--> statement-breakpoint
CREATE TABLE "task_score_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"performance_month" varchar(7) NOT NULL,
	"entry_kind" varchar(12) NOT NULL,
	"review_id" uuid NOT NULL,
	"delta" numeric(18, 6) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_ledger_source" UNIQUE("review_id","entry_kind"),
	CONSTRAINT "ledger_month_ck" CHECK ("task_score_ledger"."performance_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "vehicle_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"driver_id" uuid,
	"requested_by" uuid NOT NULL,
	"trip_kind" varchar(10) DEFAULT 'NORMAL' NOT NULL,
	"purpose" varchar(400) NOT NULL,
	"destination" varchar(300) NOT NULL,
	"passengers" smallint,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" varchar(12) DEFAULT 'REQUESTED' NOT NULL,
	"buffer_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"departed_at" timestamp with time zone,
	"returned_at" timestamp with time zone,
	"odo_start" integer,
	"odo_end" integer,
	"costs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"journey_note" text,
	"work_package_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_dates_ck" CHECK ("vehicle_bookings"."end_at" > "vehicle_bookings"."start_at"),
	CONSTRAINT "bookings_status_ck" CHECK ("vehicle_bookings"."status" IN ('REQUESTED','APPROVED','DISPATCHED','RETURNED','REJECTED','CANCELLED')),
	CONSTRAINT "bookings_kind_ck" CHECK ("vehicle_bookings"."trip_kind" IN ('NORMAL','SPECIAL')),
	CONSTRAINT "bookings_driver_ck" CHECK ("vehicle_bookings"."status" NOT IN ('APPROVED','DISPATCHED','RETURNED') OR "vehicle_bookings"."driver_id" IS NOT NULL),
	CONSTRAINT "bookings_odo_ck" CHECK ("vehicle_bookings"."odo_end" IS NULL OR "vehicle_bookings"."odo_end" >= "vehicle_bookings"."odo_start")
);
--> statement-breakpoint
CREATE TABLE "vehicle_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"booking_id" uuid,
	"items" jsonb NOT NULL,
	"passed" boolean NOT NULL,
	"note" text,
	"checked_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"booking_id" uuid,
	"severity" varchar(10) NOT NULL,
	"description" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"resolution" text,
	"reported_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"kind" varchar(12) NOT NULL,
	"done_date" date NOT NULL,
	"odometer" integer,
	"cost" numeric(14, 0),
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plate" varchar(20) NOT NULL,
	"name" varchar(150) NOT NULL,
	"seats" smallint NOT NULL,
	"odometer" integer DEFAULT 0 NOT NULL,
	"inspection_until" date,
	"insurance_until" date,
	"next_service_date" date,
	"next_service_odo" integer,
	"blocked_reason" text,
	"blocked_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicles_plate_unique" UNIQUE("plate"),
	CONSTRAINT "vehicles_numbers_ck" CHECK ("vehicles"."seats" > 0 AND "vehicles"."odometer" >= 0)
);
--> statement-breakpoint
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_ck";--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ALTER COLUMN "target_snapshot" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ALTER COLUMN "final_kpi" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ALTER COLUMN "grade" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "task_progress" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "task_reviews" ALTER COLUMN "reviewed_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "planning_mode" varchar(12) DEFAULT 'RECURRING' NOT NULL;--> statement-breakpoint
ALTER TABLE "job_versions" ADD COLUMN "ruleset" varchar(8) DEFAULT 'LEGACY' NOT NULL;--> statement-breakpoint
ALTER TABLE "job_versions" ADD COLUMN "scale_unit" varchar(200);--> statement-breakpoint
ALTER TABLE "job_versions" ADD COLUMN "scale_rules" jsonb;--> statement-breakpoint
ALTER TABLE "job_versions" ADD COLUMN "criteria" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "job_versions" ADD COLUMN "grade_guide" jsonb;--> statement-breakpoint
ALTER TABLE "job_versions" ADD COLUMN "auto_accept" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "job_versions" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "kpi_policies" ADD COLUMN "calc_mode" varchar(12) DEFAULT 'LEGACY_5' NOT NULL;--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ADD COLUMN "evaluation_status" varchar(32) DEFAULT 'EVALUATED' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "priority" varchar(10) DEFAULT 'NORMAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "requires_confirm" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN "is_lead" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "task_reviews" ADD COLUMN "mode" varchar(20) DEFAULT 'MANUAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "task_reviews" ADD COLUMN "criteria_results" jsonb;--> statement-breakpoint
ALTER TABLE "work_packages" ADD COLUMN "calc_mode" varchar(12) DEFAULT 'LEGACY_5' NOT NULL;--> statement-breakpoint
ALTER TABLE "work_packages" ADD COLUMN "criteria_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "work_packages" ADD COLUMN "auto_accept_snapshot" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "grade_policies" ADD CONSTRAINT "grade_policies_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_policies" ADD CONSTRAINT "grade_policies_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_policies" ADD CONSTRAINT "grade_policies_approved_by_app_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_memberships" ADD CONSTRAINT "group_memberships_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_memberships" ADD CONSTRAINT "group_memberships_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_imported_by_app_users_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overload_requests" ADD CONSTRAINT "overload_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overload_requests" ADD CONSTRAINT "overload_requests_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_findings" ADD CONSTRAINT "quality_findings_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_findings" ADD CONSTRAINT "quality_findings_inspection_id_quality_inspections_id_fk" FOREIGN KEY ("inspection_id") REFERENCES "public"."quality_inspections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_findings" ADD CONSTRAINT "quality_findings_work_package_id_work_packages_id_fk" FOREIGN KEY ("work_package_id") REFERENCES "public"."work_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_findings" ADD CONSTRAINT "quality_findings_responsible_id_employees_id_fk" FOREIGN KEY ("responsible_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_findings" ADD CONSTRAINT "quality_findings_reported_by_app_users_id_fk" FOREIGN KEY ("reported_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_findings" ADD CONSTRAINT "quality_findings_closed_by_app_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_inspections" ADD CONSTRAINT "quality_inspections_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_inspections" ADD CONSTRAINT "quality_inspections_inspector_id_employees_id_fk" FOREIGN KEY ("inspector_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_inspections" ADD CONSTRAINT "quality_inspections_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_deliveries" ADD CONSTRAINT "report_deliveries_report_version_id_monthly_report_versions_id_fk" FOREIGN KEY ("report_version_id") REFERENCES "public"."monthly_report_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_deliveries" ADD CONSTRAINT "report_deliveries_accountant_id_app_users_id_fk" FOREIGN KEY ("accountant_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_changes" ADD CONSTRAINT "shift_changes_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_changes" ADD CONSTRAINT "shift_changes_changed_by_app_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_from_shift_id_shifts_id_fk" FOREIGN KEY ("from_shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_to_shift_id_shifts_id_fk" FOREIGN KEY ("to_shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_outgoing_by_employees_id_fk" FOREIGN KEY ("outgoing_by") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_incoming_by_employees_id_fk" FOREIGN KEY ("incoming_by") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_resolved_by_app_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_logs" ADD CONSTRAINT "shift_logs_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_logs" ADD CONSTRAINT "shift_logs_resolved_by_app_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_logs" ADD CONSTRAINT "shift_logs_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_decisions" ADD CONSTRAINT "task_decisions_work_package_id_work_packages_id_fk" FOREIGN KEY ("work_package_id") REFERENCES "public"."work_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_decisions" ADD CONSTRAINT "task_decisions_urgent_task_id_work_packages_id_fk" FOREIGN KEY ("urgent_task_id") REFERENCES "public"."work_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_decisions" ADD CONSTRAINT "task_decisions_overload_id_overload_requests_id_fk" FOREIGN KEY ("overload_id") REFERENCES "public"."overload_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_decisions" ADD CONSTRAINT "task_decisions_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_proposals" ADD CONSTRAINT "task_proposals_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_proposals" ADD CONSTRAINT "task_proposals_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_proposals" ADD CONSTRAINT "task_proposals_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_proposals" ADD CONSTRAINT "task_proposals_work_package_id_work_packages_id_fk" FOREIGN KEY ("work_package_id") REFERENCES "public"."work_packages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_score_ledger" ADD CONSTRAINT "task_score_ledger_assignment_id_task_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_score_ledger" ADD CONSTRAINT "task_score_ledger_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_score_ledger" ADD CONSTRAINT "task_score_ledger_review_id_task_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."task_reviews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_bookings" ADD CONSTRAINT "vehicle_bookings_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_bookings" ADD CONSTRAINT "vehicle_bookings_driver_id_employees_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_bookings" ADD CONSTRAINT "vehicle_bookings_requested_by_app_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_bookings" ADD CONSTRAINT "vehicle_bookings_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_bookings" ADD CONSTRAINT "vehicle_bookings_work_package_id_work_packages_id_fk" FOREIGN KEY ("work_package_id") REFERENCES "public"."work_packages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_checks" ADD CONSTRAINT "vehicle_checks_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_checks" ADD CONSTRAINT "vehicle_checks_booking_id_vehicle_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."vehicle_bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_checks" ADD CONSTRAINT "vehicle_checks_checked_by_app_users_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_incidents" ADD CONSTRAINT "vehicle_incidents_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_incidents" ADD CONSTRAINT "vehicle_incidents_booking_id_vehicle_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."vehicle_bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_incidents" ADD CONSTRAINT "vehicle_incidents_resolved_by_app_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_incidents" ADD CONSTRAINT "vehicle_incidents_reported_by_app_users_id_fk" FOREIGN KEY ("reported_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_services" ADD CONSTRAINT "vehicle_services_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_services" ADD CONSTRAINT "vehicle_services_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_memberships_employee_id_effective_from_index" ON "group_memberships" USING btree ("employee_id","effective_from");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_current_membership" ON "group_memberships" USING btree ("employee_id") WHERE "group_memberships"."effective_until" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_open_overload" ON "overload_requests" USING btree ("employee_id","week_start") WHERE "overload_requests"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "quality_findings_department_id_status_index" ON "quality_findings" USING btree ("department_id","status");--> statement-breakpoint
CREATE INDEX "quality_findings_work_package_id_index" ON "quality_findings" USING btree ("work_package_id");--> statement-breakpoint
CREATE INDEX "quality_inspections_department_id_planned_date_index" ON "quality_inspections" USING btree ("department_id","planned_date");--> statement-breakpoint
CREATE INDEX "quality_inspections_inspector_id_status_index" ON "quality_inspections" USING btree ("inspector_id","status");--> statement-breakpoint
CREATE INDEX "shift_logs_shift_id_index" ON "shift_logs" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "shifts_department_id_start_at_index" ON "shifts" USING btree ("department_id","start_at");--> statement-breakpoint
CREATE INDEX "shifts_employee_id_start_at_index" ON "shifts" USING btree ("employee_id","start_at");--> statement-breakpoint
CREATE INDEX "task_decisions_work_package_id_created_at_index" ON "task_decisions" USING btree ("work_package_id","created_at");--> statement-breakpoint
CREATE INDEX "task_proposals_department_id_week_start_status_index" ON "task_proposals" USING btree ("department_id","week_start","status");--> statement-breakpoint
CREATE INDEX "task_score_ledger_employee_id_performance_month_index" ON "task_score_ledger" USING btree ("employee_id","performance_month");--> statement-breakpoint
CREATE INDEX "task_score_ledger_assignment_id_index" ON "task_score_ledger" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "vehicle_bookings_vehicle_id_start_at_index" ON "vehicle_bookings" USING btree ("vehicle_id","start_at");--> statement-breakpoint
CREATE INDEX "vehicle_bookings_driver_id_start_at_index" ON "vehicle_bookings" USING btree ("driver_id","start_at");--> statement-breakpoint
CREATE INDEX "vehicle_checks_vehicle_id_created_at_index" ON "vehicle_checks" USING btree ("vehicle_id","created_at");--> statement-breakpoint
CREATE INDEX "vehicle_incidents_vehicle_id_resolved_at_index" ON "vehicle_incidents" USING btree ("vehicle_id","resolved_at");--> statement-breakpoint
ALTER TABLE "job_versions" ADD CONSTRAINT "job_versions_ruleset_ck" CHECK ("job_versions"."ruleset" IN ('LEGACY','KPI7'));--> statement-breakpoint
ALTER TABLE "kpi_policies" ADD CONSTRAINT "kpi_policies_mode_ck" CHECK ("kpi_policies"."calc_mode" IN ('LEGACY_5','KPI7'));--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ADD CONSTRAINT "scores_evaluation_ck" CHECK ("monthly_employee_scores"."evaluation_status" IN ('EVALUATED','NOT_EVALUATED_VALID_ABSENCE'));--> statement-breakpoint
ALTER TABLE "monthly_employee_scores" ADD CONSTRAINT "scores_complete_ck" CHECK (("monthly_employee_scores"."evaluation_status" = 'EVALUATED' AND num_nulls("monthly_employee_scores"."target_snapshot", "monthly_employee_scores"."final_kpi", "monthly_employee_scores"."grade") = 0) OR ("monthly_employee_scores"."evaluation_status" <> 'EVALUATED' AND num_nonnulls("monthly_employee_scores"."final_kpi", "monthly_employee_scores"."grade") = 0));--> statement-breakpoint
ALTER TABLE "task_reviews" ADD CONSTRAINT "reviews_mode_ck" CHECK (("task_reviews"."mode" = 'MANUAL' AND "task_reviews"."reviewed_by" IS NOT NULL) OR ("task_reviews"."mode" = 'AUTO_NO_EXCEPTION' AND "task_reviews"."reviewed_by" IS NULL));--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_ck" CHECK ("user_roles"."role_key" IN ('SYSTEM_ADMIN','COMPANY_LEADER','OFFICE_HEAD','DEPARTMENT_MANAGER','ACCOUNTANT','EMPLOYEE'));--> statement-breakpoint
ALTER TABLE "work_packages" ADD CONSTRAINT "packages_mode_ck" CHECK ("work_packages"."calc_mode" = 'LEGACY_5' OR ("work_packages"."calc_mode" = 'KPI7' AND "work_packages"."unit_quantity" = 1));