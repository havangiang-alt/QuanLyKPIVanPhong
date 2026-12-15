-- THAM CHIEU LOGICAL POSTGRES - KHONG CHAY TRUC TIEP TREN REPO KHI CHUA AUDIT
-- MUST adapt to existing schema and migrations; use transactional, additive changes.
CREATE TABLE IF NOT EXISTS kpi_work_group (
 id uuid PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS kpi_catalog_v2 (
 id uuid PRIMARY KEY, group_id uuid NOT NULL REFERENCES kpi_work_group(id), code text NOT NULL UNIQUE,
 title text NOT NULL, status text NOT NULL CHECK(status IN ('DRAFT','ACTIVE','RETIRED'))
);
CREATE TABLE IF NOT EXISTS kpi_catalog_version_v2 (
 id uuid PRIMARY KEY, catalog_id uuid NOT NULL REFERENCES kpi_catalog_v2(id), version integer NOT NULL,
 difficulty integer NOT NULL CHECK(difficulty BETWEEN 1 AND 5), base_points numeric(18,6) NOT NULL,
 scale_rules jsonb, acceptance_rules jsonb, critical_rules jsonb,
 effective_from date, status text NOT NULL, approved_by uuid, approved_at timestamptz,
 UNIQUE(catalog_id, version), CHECK(base_points=difficulty*2)
);
CREATE TABLE IF NOT EXISTS kpi_task_v2 (
 id uuid PRIMARY KEY, catalog_version_id uuid NOT NULL REFERENCES kpi_catalog_version_v2(id),
 week_plan_id uuid, service_month char(7), priority text NOT NULL DEFAULT 'NORMAL',
 scale numeric(4,2) NOT NULL CHECK(scale IN (1,1.5,2)),
 pool numeric(18,6) NOT NULL CHECK(pool>=0), due_at timestamptz, status text NOT NULL,
 row_version integer NOT NULL DEFAULT 1, legacy_id text UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS kpi_task_participant_v2 (
 task_id uuid NOT NULL REFERENCES kpi_task_v2(id), employee_id uuid NOT NULL,
 share numeric(10,8) NOT NULL CHECK(share>0 AND share<=1),
 PRIMARY KEY(task_id, employee_id)
);
-- Enforce SUM(share)=1 when APPROVING a task in a SERIALIZABLE/locked application transaction;
-- CHECK cannot validate sum across rows.
CREATE TABLE IF NOT EXISTS kpi_acceptance_v2 (
 id uuid PRIMARY KEY, task_id uuid NOT NULL REFERENCES kpi_task_v2(id), revision int NOT NULL,
 grade int NOT NULL CHECK(grade IN (0,50,70,100)),
 mode text NOT NULL CHECK(mode IN ('MANUAL','AUTO_NO_EXCEPTION')),
 reviewer_id uuid, criteria_result jsonb, reason text,
 accepted_at timestamptz NOT NULL DEFAULT now(), UNIQUE(task_id,revision)
);
CREATE TABLE IF NOT EXISTS kpi_score_ledger_v2 (
 id uuid PRIMARY KEY, task_id uuid NOT NULL REFERENCES kpi_task_v2(id),
 employee_id uuid NOT NULL, service_month char(7) NOT NULL, acceptance_id uuid NOT NULL REFERENCES kpi_acceptance_v2(id),
 delta numeric(18,6) NOT NULL, idempotency_key text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_kpi_ledger_month ON kpi_score_ledger_v2(service_month,employee_id);
CREATE TABLE IF NOT EXISTS kpi_target_version_v2 (
 id uuid PRIMARY KEY, employee_id uuid NOT NULL, service_month char(7) NOT NULL,
 version int NOT NULL, points numeric(18,6) NOT NULL CHECK(points>0),
 status text NOT NULL, approved_by uuid, approved_at timestamptz,
 justification text, UNIQUE(employee_id,service_month,version)
);
CREATE TABLE IF NOT EXISTS kpi_grade_policy_v2 (
 id uuid PRIMARY KEY, group_id uuid, effective_month char(7) NOT NULL, version int NOT NULL,
 a_min numeric(10,4) NOT NULL, b_min numeric(10,4) NOT NULL,
 status text NOT NULL, approved_by uuid, approved_at timestamptz,
 CHECK(a_min>b_min AND b_min>=0)
);
CREATE TABLE IF NOT EXISTS kpi_report_version_v2 (
 id uuid PRIMARY KEY, service_month char(7) NOT NULL, version int NOT NULL,
 content_hash char(64) NOT NULL, data_snapshot jsonb NOT NULL,
 head_verified_by uuid, leader_approved_by uuid, published_at timestamptz,
 immutable boolean NOT NULL DEFAULT true, UNIQUE(service_month,version)
);
CREATE TABLE IF NOT EXISTS kpi_report_delivery_v2 (
 id uuid PRIMARY KEY, report_id uuid NOT NULL REFERENCES kpi_report_version_v2(id),
 accountant_id uuid NOT NULL, delivered_at timestamptz,
 acknowledged_at timestamptz, processing_status text, reason text,
 UNIQUE(report_id,accountant_id)
);
CREATE TABLE IF NOT EXISTS kpi_audit_event_v2 (
 id uuid PRIMARY KEY, actor_id uuid, event_type text NOT NULL, resource_type text NOT NULL,
 resource_id text NOT NULL, before_state jsonb, after_state jsonb,
 event_at timestamptz NOT NULL DEFAULT now(), correlation_id text
);
-- Additional entities in 02_THIET_KE/03_DATA_MODEL_ERD.md: employee membership, week plan,
-- submission, file storage, decisions, shift, handover, booking, journey, incident, import, notifications.
-- For PostgreSQL vehicle exact-overlap exclusion: implement on active approved bookings with
-- gist extension + tstzrange, or use explicit locking plus overlapping range test.
