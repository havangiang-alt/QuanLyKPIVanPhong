-- Bất biến dữ liệu lịch sử (DATA_MODEL mục C, DDL tham khảo mục "BẤT BIẾN CẦN BỔ SUNG").
CREATE FUNCTION kpi_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_RECORD: bảng % không cho phép %', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_events_immutable BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER task_reviews_immutable BEFORE UPDATE OR DELETE ON task_reviews FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER task_submissions_immutable BEFORE UPDATE OR DELETE ON task_submissions FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER task_progress_immutable BEFORE UPDATE OR DELETE ON task_progress FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER monthly_scores_immutable BEFORE UPDATE OR DELETE ON monthly_employee_scores FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
CREATE TRIGGER report_exports_immutable BEFORE UPDATE OR DELETE ON report_exports FOR EACH ROW EXECUTE FUNCTION kpi_forbid_change();
--> statement-breakpoint
-- Báo cáo đã khóa: chỉ được chuyển LOCKED -> SUPERSEDED, mọi cột khác giữ nguyên.
CREATE FUNCTION kpi_guard_report() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE_RECORD: không xóa báo cáo tháng' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status = 'SUPERSEDED' OR (OLD.status = 'LOCKED' AND (
       NEW.status <> 'SUPERSEDED' OR (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status'))) THEN
    RAISE EXCEPTION 'IMMUTABLE_RECORD: báo cáo đã khóa không được sửa' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER monthly_reports_guard BEFORE UPDATE OR DELETE ON monthly_report_versions FOR EACH ROW EXECUTE FUNCTION kpi_guard_report();
--> statement-breakpoint
-- Phiên bản danh mục / chính sách / mục tiêu đã duyệt: nội dung bất biến, chỉ được đổi sang trạng thái kết thúc.
CREATE FUNCTION kpi_guard_approved() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE_RECORD: không xóa phiên bản trong %', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.approval_state IN ('APPROVED','RETIRED','ARCHIVED') AND (
       NEW.approval_state NOT IN ('RETIRED','ARCHIVED')
       OR (to_jsonb(NEW) - 'approval_state') IS DISTINCT FROM (to_jsonb(OLD) - 'approval_state')) THEN
    RAISE EXCEPTION 'IMMUTABLE_RECORD: phiên bản đã duyệt trong % không được sửa', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER job_versions_guard BEFORE UPDATE OR DELETE ON job_versions FOR EACH ROW EXECUTE FUNCTION kpi_guard_approved();
--> statement-breakpoint
CREATE TRIGGER kpi_policies_guard BEFORE UPDATE OR DELETE ON kpi_policies FOR EACH ROW EXECUTE FUNCTION kpi_guard_approved();
--> statement-breakpoint
CREATE TRIGGER targets_guard BEFORE UPDATE OR DELETE ON employee_month_targets FOR EACH ROW EXECUTE FUNCTION kpi_guard_approved();
--> statement-breakpoint
CREATE TRIGGER target_defaults_guard BEFORE UPDATE OR DELETE ON target_defaults FOR EACH ROW EXECUTE FUNCTION kpi_guard_approved();
--> statement-breakpoint
-- Điểm snapshot của gói đã công bố không đổi; gói đã công bố không bị xóa.
CREATE FUNCTION kpi_guard_package() RETURNS trigger LANGUAGE plpgsql AS $$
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
--> statement-breakpoint
CREATE TRIGGER work_packages_guard BEFORE UPDATE OR DELETE ON work_packages FOR EACH ROW EXECUTE FUNCTION kpi_guard_package();
--> statement-breakpoint
-- Tổng tỷ phần của gói đã công bố phải đúng 1 và tổng điểm chia phải bằng điểm gói (kiểm tra khi COMMIT).
CREATE FUNCTION kpi_check_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pid uuid; pkg record; s numeric; p numeric;
BEGIN
  IF TG_TABLE_NAME = 'work_packages' THEN pid := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN pid := OLD.work_package_id;
  ELSE pid := NEW.work_package_id; END IF;
  SELECT publish_state, total_points_snapshot INTO pkg FROM work_packages WHERE id = pid;
  IF FOUND AND pkg.publish_state = 'PUBLISHED' THEN
    SELECT coalesce(sum(allocation_share),0), coalesce(sum(assigned_points_snapshot),0) INTO s, p
      FROM task_assignments WHERE work_package_id = pid;
    IF s <> 1 OR p <> pkg.total_points_snapshot THEN
      RAISE EXCEPTION 'INVALID_ALLOCATION: tổng tỷ phần %, tổng điểm % / %', s, p, pkg.total_points_snapshot USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER assignments_allocation AFTER INSERT OR UPDATE OF allocation_share, assigned_points_snapshot, work_package_id OR DELETE ON task_assignments
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION kpi_check_allocation();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER packages_allocation AFTER INSERT OR UPDATE OF publish_state ON work_packages
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION kpi_check_allocation();
--> statement-breakpoint
-- current_review_id phải thuộc đúng lượt việc.
CREATE FUNCTION kpi_check_current_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.current_review_id IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM task_reviews WHERE id = NEW.current_review_id AND assignment_id = NEW.id AND outcome = 'ACCEPT') THEN
    RAISE EXCEPTION 'INVALID_CURRENT_REVIEW' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER assignments_current_review BEFORE INSERT OR UPDATE OF current_review_id ON task_assignments FOR EACH ROW EXECUTE FUNCTION kpi_check_current_review();
--> statement-breakpoint
CREATE SEQUENCE appeal_code_seq;
