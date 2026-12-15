import { api } from "@/server/api";
import { getReport, updateReport, zReportPatch } from "@/server/services/monthly";

export const GET = api({}, ({ ctx, params }) => getReport(ctx, params.id!));
export const PATCH = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zReportPatch }, ({ ctx, params, body }) => updateReport(ctx, params.id!, body));
