import { api } from "@/server/api";
import { replan, zReplan } from "@/server/services/coordination";

/** Giãn việc khi nhân viên quá tải, không gắn với việc khẩn cụ thể. */
export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zReplan }, ({ ctx, body }) => replan(ctx, null, body));
