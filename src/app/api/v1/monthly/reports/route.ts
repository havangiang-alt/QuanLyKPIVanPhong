import { api } from "@/server/api";
import { createReport, listReports, zReportCreate, zReportList } from "@/server/services/monthly";

export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zReportList }, ({ ctx, query }) => listReports(ctx, query));
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zReportCreate, status: 201 }, ({ ctx, body }) => createReport(ctx, body));
