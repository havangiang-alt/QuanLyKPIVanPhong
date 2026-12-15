import { notFound } from "@/lib/errors";
import { api, zMonth } from "@/server/api";
import { proposeTarget, zTargetPut } from "@/server/services/policy";

/** PUT /kpi/targets/{employeeId}/{month}: đề xuất điểm KPI tối thiểu; chưa có hiệu lực cho tới khi duyệt. */
export const PUT = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zTargetPut }, ({ ctx, params, body }) => {
  if (!zMonth.safeParse(params.month).success) throw notFound("Kỳ");
  return proposeTarget(ctx, params.id!, params.month!, body);
});
