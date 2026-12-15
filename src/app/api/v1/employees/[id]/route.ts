import { api } from "@/server/api";
import { getEmployee, updateEmployee, zEmployeeUpdate } from "@/server/services/org";

export const GET = api({}, ({ ctx, params }) => getEmployee(ctx, params.id!));
export const PATCH = api({ roles: ["SYSTEM_ADMIN"], body: zEmployeeUpdate }, ({ ctx, params, body }) => updateEmployee(ctx, params.id!, body));
/** Ngừng hoạt động và khóa tài khoản liên quan; KPI lịch sử giữ nguyên. */
export const DELETE = api({ roles: ["SYSTEM_ADMIN"] }, ({ ctx, params }) => updateEmployee(ctx, params.id!, { employmentStatus: "INACTIVE" }));
