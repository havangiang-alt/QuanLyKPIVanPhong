-- Bất biến, chống trùng và bổ sung dữ liệu cho bản 7 nhóm. Không xóa, không tính lại điểm lịch sử.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE TRIGGER score_ledger_immutable BEFORE UPDATE OR DELETE ON task_score_ledger FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER task_decisions_immutable BEFORE UPDATE OR DELETE ON task_decisions FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER shift_changes_immutable BEFORE UPDATE OR DELETE ON shift_changes FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER vehicle_checks_immutable BEFORE UPDATE OR DELETE ON vehicle_checks FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER vehicle_services_immutable BEFORE UPDATE OR DELETE ON vehicle_services FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER grade_policies_guard BEFORE UPDATE OR DELETE ON grade_policies FOR EACH ROW EXECUTE FUNCTION kpi_guard_approved();
--> statement-breakpoint
-- Cùng xe, cùng lái xe hoặc cùng người trực không thể giao nhau về thời gian, kể cả khi hai yêu cầu đến cùng lúc.
ALTER TABLE vehicle_bookings ADD CONSTRAINT bookings_vehicle_overlap EXCLUDE USING gist (vehicle_id WITH =, tstzrange(start_at, end_at) WITH &&) WHERE (status IN ('APPROVED','DISPATCHED'));
--> statement-breakpoint
ALTER TABLE vehicle_bookings ADD CONSTRAINT bookings_driver_overlap EXCLUDE USING gist (driver_id WITH =, tstzrange(start_at, end_at) WITH &&) WHERE (status IN ('APPROVED','DISPATCHED'));
--> statement-breakpoint
ALTER TABLE shifts ADD CONSTRAINT shifts_employee_overlap EXCLUDE USING gist (employee_id WITH =, tstzrange(start_at, end_at) WITH &&) WHERE (status = 'PLANNED');
--> statement-breakpoint
-- Chữ ký bàn giao đã xác nhận không được sửa hoặc xóa.
CREATE FUNCTION kpi_guard_handover() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE_RECORD: không xóa biên bản bàn giao' USING ERRCODE = 'restrict_violation';
  END IF;
  IF (NEW.from_shift_id, NEW.to_shift_id, NEW.checklist, NEW.exceptions, NEW.outgoing_by, NEW.outgoing_at)
     IS DISTINCT FROM (OLD.from_shift_id, OLD.to_shift_id, OLD.checklist, OLD.exceptions, OLD.outgoing_by, OLD.outgoing_at)
     OR (OLD.incoming_by IS NOT NULL AND (NEW.incoming_by, NEW.incoming_at, NEW.incoming_note, NEW.disputed)
         IS DISTINCT FROM (OLD.incoming_by, OLD.incoming_at, OLD.incoming_note, OLD.disputed)) THEN
    RAISE EXCEPTION 'IMMUTABLE_RECORD: xác nhận bàn giao không được sửa' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER shift_handovers_guard BEFORE UPDATE OR DELETE ON shift_handovers FOR EACH ROW EXECUTE FUNCTION kpi_guard_handover();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION kpi_guard_package() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.publish_state = 'PUBLISHED' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'IMMUTABLE_RECORD: không xóa công việc đã giao' USING ERRCODE = 'restrict_violation';
    END IF;
    IF (NEW.job_version_id, NEW.policy_id, NEW.unit_quantity, NEW.scale_factor, NEW.complexity_snapshot,
        NEW.point_factor_snapshot, NEW.base_points_snapshot, NEW.total_points_snapshot, NEW.publish_state,
        NEW.calc_mode, NEW.criteria_snapshot, NEW.auto_accept_snapshot)
       IS DISTINCT FROM
       (OLD.job_version_id, OLD.policy_id, OLD.unit_quantity, OLD.scale_factor, OLD.complexity_snapshot,
        OLD.point_factor_snapshot, OLD.base_points_snapshot, OLD.total_points_snapshot, OLD.publish_state,
        OLD.calc_mode, OLD.criteria_snapshot, OLD.auto_accept_snapshot) THEN
      RAISE EXCEPTION 'IMMUTABLE_RECORD: điểm của công việc đã giao không được sửa' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
UPDATE departments SET planning_mode = 'PROPOSAL' WHERE code IN ('HC','NS','LX');
--> statement-breakpoint
-- Nhóm hiện tại là căn cứ duy nhất có thể xác minh; lịch sử chuyển nhóm trước đây nằm trong nhật ký.
INSERT INTO group_memberships (employee_id, department_id, effective_from, reason)
SELECT id, department_id, (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'Bổ sung khi nâng cấp 7 nhóm' FROM employees;
--> statement-breakpoint
-- Ghi lại đúng số điểm đang hiệu lực, không tính lại.
INSERT INTO task_score_ledger (assignment_id, employee_id, performance_month, entry_kind, review_id, delta, created_at)
SELECT a.id, a.employee_id, p.performance_month, 'BACKFILL', r.id, r.awarded_points_snapshot, r.reviewed_at
  FROM task_assignments a JOIN work_packages p ON p.id = a.work_package_id JOIN task_reviews r ON r.id = a.current_review_id
 WHERE a.progress_status = 'DA_NGHIEM_THU';
