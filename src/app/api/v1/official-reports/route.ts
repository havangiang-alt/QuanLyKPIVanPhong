import { api } from "@/server/api";
import { listOfficial, zOfficialQuery } from "@/server/services/accounting";

export const GET = api({ roles: ["ACCOUNTANT", "COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zOfficialQuery }, ({ ctx, query }) => listOfficial(ctx, query));
