import { api } from "@/server/api";
import { publishWeek, weekPlans, zWeekAction } from "@/server/services/recurring";

/** Tình trạng kế hoạch tuần của mọi nhóm */
export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zWeekAction }, ({ ctx, query }) => weekPlans(ctx, query.weekStart));
/** Giao việc tuần: công bố mọi kế hoạch nháp của tuần */
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zWeekAction }, ({ ctx, body }) => publishWeek(ctx, body.weekStart));
