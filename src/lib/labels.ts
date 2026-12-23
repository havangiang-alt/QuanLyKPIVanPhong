/** Nhãn tiếng Việt và định dạng hiển thị dùng chung cho giao diện và báo cáo. */
import { Decimal } from "@/domain/kpi";

export const TASK_STATUS: Record<string, string> = {
  CHUA_THUC_HIEN: "Chưa thực hiện",
  DANG_THUC_HIEN: "Đang thực hiện",
  CHO_XU_LY: "Chờ xử lý",
  TAM_DUNG: "Tạm dừng",
  CHO_NGHIEM_THU: "Chờ nghiệm thu",
  DA_NGHIEM_THU: "Đã nghiệm thu",
  DA_HUY: "Đã hủy",
};
export const REPORT_STATUS: Record<string, string> = {
  NONE: "Chưa lập",
  DRAFT: "Đang lập",
  SUBMITTED: "Chờ phê duyệt",
  RETURNED: "Bị trả lại",
  LOCKED: "Đã khóa",
  SUPERSEDED: "Đã thay thế",
};
export const APPROVAL: Record<string, string> = {
  DRAFT: "Dự thảo",
  PROPOSED: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  RETIRED: "Hết hiệu lực",
  ARCHIVED: "Ngừng sử dụng",
};
export const APPEAL_STATUS: Record<string, string> = {
  OPEN: "Mới gửi",
  RESPONDED: "Đã giải trình",
  ESCALATED: "Chuyển lãnh đạo",
  DECIDED: "Được chấp nhận",
  REJECTED: "Không chấp nhận",
  RESOLVED: "Đã thống nhất",
};
export const EXCEPTION_TYPE: Record<string, string> = {
  WORKLOAD_SHORTAGE: "Thiếu việc khách quan",
  VALID_LEAVE: "Nghỉ hợp lệ",
  SYSTEM_ERROR: "Lỗi hệ thống",
  SCHEDULE_CHANGE: "Thay đổi lịch",
  TASK_CANCELLED: "Hủy công việc",
  OTHER: "Khác",
};
export const EXCEPTION_STATUS: Record<string, string> = { OPEN: "Chờ quyết định", APPROVED: "Chấp thuận", REJECTED: "Không chấp thuận" };
export const RESOLUTION: Record<string, string> = {
  KEEP_TARGET: "Giữ mục tiêu",
  ADJUST_TARGET: "Điều chỉnh mục tiêu",
  CONFIRM_CANCEL: "Xác nhận hủy việc",
  REOPEN_TASK: "Mở lại công việc",
  NOT_EVALUATED: "Không đánh giá (nghỉ hợp lệ trọn tháng)",
};
export const CANCEL_KIND: Record<string, string> = {
  OBJECTIVE: "Lý do khách quan",
  ASSIGNMENT_ERROR: "Giao nhầm / giao trùng",
  EMPLOYEE_FAULT: "Nhân viên không thực hiện",
};
export const ADJUSTMENT_KIND: Record<string, string> = { BONUS: "Điểm cộng", PENALTY: "Điểm trừ" };
export const ADJUSTMENT_STATUS: Record<string, string> = { PROPOSED: "Chờ duyệt", APPROVED: "Đã duyệt", REJECTED: "Từ chối" };
export const PRIORITY: Record<string, string> = { LOW: "Thấp", NORMAL: "Bình thường", HIGH: "Cao", URGENT: "Khẩn" };
export const EMPLOYMENT: Record<string, string> = { ACTIVE: "Đang làm việc", LEAVE: "Đang nghỉ", INACTIVE: "Ngừng hoạt động" };
export const ROLE: Record<string, string> = {
  SYSTEM_ADMIN: "Quản trị hệ thống",
  COMPANY_LEADER: "Lãnh đạo công ty",
  OFFICE_HEAD: "Trưởng phòng Hành chính",
  DEPARTMENT_MANAGER: "Phụ trách bộ phận",
  ACCOUNTANT: "Kế toán",
  EMPLOYEE: "Nhân viên",
};

export const NOT_EVALUATED = "Không đánh giá";
export const CALC_MODE: Record<string, string> = { LEGACY_5: "Quy chế 5 bộ phận (kỳ cũ)", KPI7: "Quy tắc 7 nhóm" };
export const DELIVERY: Record<string, string> = { NOT_PROCESSED: "Chưa xử lý", PROCESSING: "Đang xử lý", PROCESSED: "Đã xử lý", NO_ADJUSTMENT: "Không cần điều chỉnh" };
export const BOOKING: Record<string, string> = { REQUESTED: "Chờ duyệt", APPROVED: "Đã duyệt", DISPATCHED: "Đang đi", RETURNED: "Đã về", REJECTED: "Từ chối", CANCELLED: "Đã hủy" };
export const SEVERITY: Record<string, string> = { MINOR: "Nhẹ", MAJOR: "Nghiêm trọng", CRITICAL: "Rất nghiêm trọng" };
export const FINDING: Record<string, string> = { OPEN: "Chờ khắc phục", REMEDIATED: "Chờ xác nhận", CLOSED: "Đã khắc phục", DISMISSED: "Không phải lỗi" };
export const PROPOSAL: Record<string, string> = { SUBMITTED: "Chờ duyệt", APPROVED: "Đã duyệt", REJECTED: "Từ chối", WITHDRAWN: "Đã rút" };
export const SERVICE_KIND: Record<string, string> = { MAINTENANCE: "Bảo dưỡng", INSPECTION: "Đăng kiểm", INSURANCE: "Bảo hiểm", REPAIR: "Sửa chữa" };
export const AUTO_ACCEPT_LABEL = "Tự động nghiệm thu – không ghi nhận ngoại lệ";
export const AUTO_DAILY_LABEL = "Tự hoàn thành cuối ngày (nhân viên không cập nhật)";
/** Người/cách nghiệm thu hiển thị khi không có người duyệt */
export const autoReviewText = (mode: string | null | undefined) => (mode === "AUTO_DAILY" ? AUTO_DAILY_LABEL : AUTO_ACCEPT_LABEL);

type Num = string | number | null | undefined;
const empty = (v: Num): v is null | undefined | "" => v === null || v === undefined || v === "";
const vi = (s: string) => {
  const [i, d] = s.split(".") as [string, string?];
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (d ? `,${d}` : "");
};
/** 2 số lẻ, dấu phẩy thập phân */
export const fmt = (v: Num, dp = 2) => (empty(v) ? "—" : vi(new Decimal(v).toFixed(dp)));
/** Tỷ lệ/KPI %: cắt bớt thay vì làm tròn lên để 89,9999 không hiện thành 90,00 khi xếp loại B. */
export const fmtKpi = (v: Num) => (empty(v) ? "—" : vi(new Decimal(v).toFixed(2, Decimal.ROUND_DOWN)));
/** Bỏ số 0 thừa */
export const fmtNum = (v: Num) => (empty(v) ? "—" : vi(new Decimal(v).toDecimalPlaces(4).toFixed()));
export const fmtRate = (v: Num) => (empty(v) ? "—" : `${vi(new Decimal(v).times(100).toDecimalPlaces(2).toFixed())}%`);

const tz = "Asia/Ho_Chi_Minh";
export const fmtDate = (v: string | Date | null | undefined) => {
  if (!v) return "—";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split("-").reverse().join("/");
  return new Intl.DateTimeFormat("vi-VN", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(v));
};
export const fmtDateTime = (v: string | Date | null | undefined) =>
  v ? `${new Intl.DateTimeFormat("vi-VN", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(v))} ${fmtDate(new Date(v))}` : "—";
export const fmtMonth = (m: string | null | undefined) => (m ? `${m.slice(5)}/${m.slice(0, 4)}` : "—");
