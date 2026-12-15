import { api } from "@/server/api";
import { getOfficial } from "@/server/services/accounting";

export const GET = api({ roles: ["ACCOUNTANT", "COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, ({ ctx, params }) => getOfficial(ctx, params.id!));
