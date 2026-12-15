-- Lùi cấu trúc của migration 0002 và 0003 (bản 7 nhóm). Chạy bằng vai trò kpi_owner, SAU KHI SAO LƯU và đã dừng ứng dụng.
-- Từ chối chạy khi đã phát sinh dữ liệu nghiệp vụ mới: khi đó chỉ lùi ứng dụng hoặc khôi phục bản sao lưu.
BEGIN;
DO $$
DECLARE n bigint; t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['task_proposals','task_decisions','overload_requests','quality_inspections','quality_findings','shifts','vehicles','vehicle_bookings','report_deliveries','grade_policies'] LOOP
    EXECUTE format('SELECT count(*) FROM %I', t) INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: bảng % đã có % dòng dữ liệu mới', t, n; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM work_packages WHERE calc_mode = 'KPI7';
  IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: đã có % việc giao theo quy tắc 7 nhóm', n; END IF;
  SELECT count(*) INTO n FROM job_versions WHERE ruleset = 'KPI7';
  IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: lãnh đạo đã duyệt % phiên bản mã theo quy tắc 7 nhóm', n; END IF;
  SELECT count(*) INTO n FROM kpi_policies WHERE calc_mode = 'KPI7' AND approval_state <> 'DRAFT';
  IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: chính sách 7 nhóm đã được trình hoặc duyệt'; END IF;
  SELECT count(*) INTO n FROM user_roles WHERE role_key IN ('OFFICE_HEAD','ACCOUNTANT');
  IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: còn % tài khoản vai trò Trưởng phòng/Kế toán, đổi vai trò trước', n; END IF;
  SELECT count(*) INTO n FROM monthly_employee_scores WHERE evaluation_status <> 'EVALUATED';
  IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: đã có kết quả Không đánh giá'; END IF;
  SELECT count(*) INTO n FROM task_reviews WHERE reviewed_by IS NULL;
  IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: đã có nghiệm thu tự động'; END IF;
  SELECT count(*) INTO n FROM employees e JOIN departments d ON d.id = e.department_id WHERE d.code IN ('NS','LX');
  IF n > 0 THEN RAISE EXCEPTION 'KHÔNG LÙI: nhóm Nhân sự/Lái xe đã có % nhân viên', n; END IF;
END $$;

DROP TABLE job_runs, import_batches, report_deliveries, vehicle_services, vehicle_incidents, vehicle_checks, vehicle_bookings, vehicles, shift_logs, shift_handovers, shift_changes, shifts,
  quality_findings, quality_inspections, task_decisions, overload_requests, task_proposals, task_score_ledger, grade_policies, group_memberships;
DROP FUNCTION kpi_guard_handover();
DROP EXTENSION IF EXISTS btree_gist;

-- Gỡ các bản dự thảo do nâng cấp tạo ra (chưa ai duyệt, chưa dùng)
ALTER TABLE job_versions DISABLE TRIGGER job_versions_guard;
DELETE FROM job_versions WHERE approval_state = 'DRAFT' AND created_by IS NULL AND change_reason IN ('Rà soát lại theo quy tắc 7 nhóm', 'Nhập từ danh mục đề xuất 7 nhóm');
DELETE FROM jobs j WHERE NOT EXISTS (SELECT 1 FROM job_versions v WHERE v.job_id = j.id) AND j.department_id IN (SELECT id FROM departments WHERE code IN ('NS','LX'));
ALTER TABLE job_versions ENABLE TRIGGER job_versions_guard;
ALTER TABLE kpi_policies DISABLE TRIGGER kpi_policies_guard;
DELETE FROM kpi_policies WHERE calc_mode = 'KPI7' AND approval_state = 'DRAFT';
ALTER TABLE kpi_policies ENABLE TRIGGER kpi_policies_guard;
DELETE FROM positions p USING departments d WHERE d.id = p.department_id AND d.code IN ('NS','LX');
DELETE FROM departments d WHERE d.code IN ('NS','LX') AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.department_id = d.id) AND NOT EXISTS (SELECT 1 FROM audit_events a WHERE a.department_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM user_department_scopes s WHERE s.department_id = d.id);

ALTER TABLE departments DROP COLUMN planning_mode;
ALTER TABLE job_versions DROP COLUMN ruleset, DROP COLUMN scale_unit, DROP COLUMN scale_rules, DROP COLUMN criteria, DROP COLUMN grade_guide, DROP COLUMN auto_accept, DROP COLUMN review_note;
ALTER TABLE kpi_policies DROP COLUMN calc_mode;
ALTER TABLE work_packages DROP COLUMN calc_mode, DROP COLUMN criteria_snapshot, DROP COLUMN auto_accept_snapshot;
ALTER TABLE task_assignments DROP COLUMN is_lead;
ALTER TABLE task_reviews DROP COLUMN mode, DROP COLUMN criteria_results;
ALTER TABLE task_reviews ALTER COLUMN reviewed_by SET NOT NULL;
ALTER TABLE task_progress ALTER COLUMN actor_id SET NOT NULL;
ALTER TABLE monthly_employee_scores DROP COLUMN evaluation_status;
ALTER TABLE monthly_employee_scores ALTER COLUMN target_snapshot SET NOT NULL, ALTER COLUMN final_kpi SET NOT NULL, ALTER COLUMN grade SET NOT NULL;
ALTER TABLE notifications DROP COLUMN priority, DROP COLUMN requires_confirm, DROP COLUMN confirmed_at;
ALTER TABLE user_roles DROP CONSTRAINT user_roles_ck;
ALTER TABLE user_roles ADD CONSTRAINT user_roles_ck CHECK (role_key IN ('SYSTEM_ADMIN','COMPANY_LEADER','DEPARTMENT_MANAGER','EMPLOYEE'));

-- Trả hàm bảo vệ gói việc về đúng bản 0001
CREATE OR REPLACE FUNCTION kpi_guard_package() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.publish_state = 'PUBLISHED' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'IMMUTABLE_RECORD: không xóa công việc đã giao' USING ERRCODE = 'restrict_violation';
    END IF;
    IF (NEW.job_version_id, NEW.policy_id, NEW.unit_quantity, NEW.scale_factor, NEW.complexity_snapshot,
        NEW.point_factor_snapshot, NEW.base_points_snapshot, NEW.total_points_snapshot, NEW.publish_state)
       IS DISTINCT FROM
       (OLD.job_version_id, OLD.policy_id, OLD.unit_quantity, OLD.scale_factor, OLD.complexity_snapshot,
        OLD.point_factor_snapshot, OLD.base_points_snapshot, OLD.total_points_snapshot, OLD.publish_state) THEN
      RAISE EXCEPTION 'IMMUTABLE_RECORD: điểm của công việc đã giao không được sửa' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DELETE FROM drizzle.__drizzle_migrations WHERE id IN (SELECT id FROM drizzle.__drizzle_migrations ORDER BY id DESC LIMIT 2);
COMMIT;
