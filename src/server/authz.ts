/** Phân quyền theo docs/kpi-7groups-upgrade/02_THIET_KE/02_RBAC_AND_SCOPE.md — luôn kiểm tra ở máy chủ. */
import type { Role } from "@/domain/constants";
import { forbidden, scopeDenied } from "@/lib/errors";
import type { SessionUser } from "./session";

/** Trưởng phòng Hành chính có mọi quyền của phụ trách bộ phận, trên toàn bộ các nhóm (phạm vi nạp ở loadSession). */
export const hasRole = (u: SessionUser, ...roles: Role[]) =>
  u.roles.some((r) => roles.includes(r) || (r === "OFFICE_HEAD" && roles.includes("DEPARTMENT_MANAGER")));
export const isAdmin = (u: SessionUser) => hasRole(u, "SYSTEM_ADMIN");
export const isLeader = (u: SessionUser) => hasRole(u, "COMPANY_LEADER");
export const isAccountant = (u: SessionUser) => hasRole(u, "ACCOUNTANT");
/** Chỉ lãnh đạo đọc xuyên nhóm theo thẩm quyền và phê duyệt. Quản trị kỹ thuật không được duyệt hay xem điểm. */
export const isApprover = isLeader;
export const managesDept = (u: SessionUser, departmentId: string) =>
  hasRole(u, "DEPARTMENT_MANAGER") && u.scopes.some((s) => s.id === departmentId);
export const canReadDept = (u: SessionUser, departmentId: string) => isApprover(u) || managesDept(u, departmentId);

/** null = toàn công ty; [] = không có phạm vi */
export const readableDeptIds = (u: SessionUser): string[] | null =>
  isApprover(u) ? null : hasRole(u, "DEPARTMENT_MANAGER") ? u.scopes.map((s) => s.id) : [];

export function assertReadDept(u: SessionUser, departmentId: string) {
  if (!canReadDept(u, departmentId)) throw scopeDenied();
}
export function assertManageDept(u: SessionUser, departmentId: string) {
  if (!canReadDept(u, departmentId)) throw scopeDenied();
}
export function assertApprover(u: SessionUser) {
  if (!isApprover(u)) throw forbidden("Chỉ Lãnh đạo công ty được phê duyệt.");
}

/** Không tự quyết định điểm/mục tiêu/khiếu nại của chính mình (RBAC điều kiện cứng 5, Điều 11 quy chế). */
export function assertNotSelf(u: SessionUser, employeeId: string) {
  if (u.employeeId === employeeId)
    throw forbidden("Anh/chị không được tự quyết định kết quả của chính mình.", "SELF_DECISION_DENIED");
}

/** Mọi quyết định phê duyệt đi qua đây: kiểm tra lại thẩm quyền và chuẩn hóa lý do. */
export function approvalReason(u: SessionUser, reason: string | null | undefined): string | null {
  assertApprover(u);
  return reason?.trim() || null;
}
