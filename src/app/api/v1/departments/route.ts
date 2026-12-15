import { api } from "@/server/api";
import { hasRole } from "@/server/authz";
import { createDepartment, listDepartments, zDepartment } from "@/server/services/org";

/** Danh sách bộ phận dùng chung cho phụ trách trở lên; nhân viên chỉ thấy bộ phận của mình. */
export const GET = api({}, async ({ ctx }) => {
  const all = await listDepartments();
  const wide = hasRole(ctx.user, "SYSTEM_ADMIN", "COMPANY_LEADER", "DEPARTMENT_MANAGER");
  return { items: wide ? all : all.filter((d) => d.id === ctx.user.employeeDepartmentId) };
});
export const POST = api({ roles: ["SYSTEM_ADMIN"], body: zDepartment, status: 201 }, ({ ctx, body }) => createDepartment(ctx, body));
