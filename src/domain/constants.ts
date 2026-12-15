export const ROLES = ["SYSTEM_ADMIN", "COMPANY_LEADER", "OFFICE_HEAD", "DEPARTMENT_MANAGER", "ACCOUNTANT", "EMPLOYEE"] as const;
export type Role = (typeof ROLES)[number];

/** 7 trạng thái lượt việc theo Điều 7 quy chế nguồn. Nháp là trạng thái công bố riêng, không phải trạng thái thứ 8. */
export const TASK_STATUSES = [
  "CHUA_THUC_HIEN",
  "DANG_THUC_HIEN",
  "CHO_XU_LY",
  "TAM_DUNG",
  "CHO_NGHIEM_THU",
  "DA_NGHIEM_THU",
  "DA_HUY",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const REPORT_STATUSES = ["DRAFT", "SUBMITTED", "RETURNED", "APPROVED", "LOCKED", "SUPERSEDED"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Trạng thái phê duyệt chung của danh mục, chính sách, mục tiêu. */
export const APPROVAL_STATES = ["DRAFT", "PROPOSED", "APPROVED", "REJECTED", "RETIRED", "ARCHIVED"] as const;
export type ApprovalState = (typeof APPROVAL_STATES)[number];

export const APPEAL_STATUSES = ["OPEN", "RESPONDED", "ESCALATED", "DECIDED", "REJECTED", "RESOLVED"] as const;
export type AppealStatus = (typeof APPEAL_STATUSES)[number];
/** Khiếu nại chưa kết thúc: chặn khóa kỳ. */
export const OPEN_APPEAL_STATUSES: AppealStatus[] = ["OPEN", "RESPONDED", "ESCALATED"];

export const EXCEPTION_TYPES = [
  "WORKLOAD_SHORTAGE",
  "VALID_LEAVE",
  "SYSTEM_ERROR",
  "SCHEDULE_CHANGE",
  "TASK_CANCELLED",
  "OTHER",
] as const;
export type ExceptionType = (typeof EXCEPTION_TYPES)[number];

export const CANCEL_KINDS = ["OBJECTIVE", "ASSIGNMENT_ERROR", "EMPLOYEE_FAULT"] as const;
export type CancelKind = (typeof CANCEL_KINDS)[number];

export const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const EMPLOYMENT_STATUSES = ["ACTIVE", "LEAVE", "INACTIVE"] as const;

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * LEGACY_5: quy chế 5 bộ phận cũ (B×U×Q×tỷ phần×R, có cộng/trừ) – chỉ giữ cho các kỳ cũ.
 * KPI7: quy tắc 7 nhóm (D×2×Q×tỷ phần×R, U luôn bằng 1, không cộng/trừ mặc định).
 */
export const CALC_MODES = ["LEGACY_5", "KPI7"] as const;
export type CalcMode = (typeof CALC_MODES)[number];
export type Ruleset = "LEGACY" | "KPI7";
export const EVALUATION_STATUSES = ["EVALUATED", "NOT_EVALUATED_VALID_ABSENCE"] as const;
export type EvaluationStatus = (typeof EVALUATION_STATUSES)[number];
/** Các nhóm nhân viên tự đề xuất kế hoạch tuần; nhóm còn lại sinh nháp theo lịch định kỳ. */
export type PlanningMode = "PROPOSAL" | "RECURRING";
export const BOOKING_STATUSES = ["REQUESTED", "APPROVED", "DISPATCHED", "RETURNED", "REJECTED", "CANCELLED"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const DELIVERY_STATUSES = ["NOT_PROCESSED", "PROCESSING", "PROCESSED", "NO_ADJUSTMENT"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
