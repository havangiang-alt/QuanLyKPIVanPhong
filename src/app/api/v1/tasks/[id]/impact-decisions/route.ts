import { api } from "@/server/api";
import { replan, zReplan } from "@/server/services/coordination";

/** Điều chỉnh các việc khác do ưu tiên việc khẩn này. */
export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zReplan }, ({ ctx, params, body }) => replan(ctx, params.id!, body));
