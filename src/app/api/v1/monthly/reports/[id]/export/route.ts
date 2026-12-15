import { api } from "@/server/api";
import { fileResponse } from "@/server/render";
import { exportReport, zFormat } from "@/server/services/reports";

export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER", "ACCOUNTANT"], query: zFormat }, async ({ ctx, params, query }) => {
  const f = await exportReport(ctx, params.id!, query.format);
  return fileResponse(f, { "X-File-SHA256": f.sha256 });
});
