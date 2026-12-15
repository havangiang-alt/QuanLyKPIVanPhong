import { api } from "@/server/api";
import { fileResponse } from "@/server/render";
import { managementReport, zManagement } from "@/server/services/reports";

export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zManagement }, async ({ ctx, query }) => {
  const r = await managementReport(ctx, query);
  return r.file ? fileResponse(r.file) : r.table;
});
