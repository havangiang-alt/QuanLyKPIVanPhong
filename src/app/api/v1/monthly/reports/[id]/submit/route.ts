import { api } from "@/server/api";
import { submitReport } from "@/server/services/monthly";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, ({ ctx, params }) => submitReport(ctx, params.id!));
