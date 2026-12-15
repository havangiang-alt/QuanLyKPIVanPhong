import { api } from "@/server/api";
import { generateWeek, zWeekAction } from "@/server/services/recurring";

/** Tạo ngay việc nháp của một tuần cho mọi nhóm đang phụ trách */
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zWeekAction }, ({ ctx, body }) => generateWeek(ctx, body.weekStart));
