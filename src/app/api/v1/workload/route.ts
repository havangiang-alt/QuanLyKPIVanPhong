import { z } from "zod";
import { api, zDate } from "@/server/api";
import { workload } from "@/server/services/coordination";
import { isoWeekday, vnDate, weekStartOf } from "@/domain/time";

const zQuery = z.object({ weekStart: zDate.refine((d) => isoWeekday(d) === 1, "Tuần phải bắt đầu từ thứ Hai").default(() => weekStartOf(vnDate())), departmentId: z.guid().optional() });
export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zQuery }, ({ ctx, query }) => workload(ctx, query.weekStart, query.departmentId));
