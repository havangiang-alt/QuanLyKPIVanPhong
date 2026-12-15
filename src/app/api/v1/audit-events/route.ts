import { api } from "@/server/api";
import { listAudit, zAudit } from "@/server/services/overview";

export const GET = api({ roles: ["SYSTEM_ADMIN", "COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zAudit }, ({ ctx, query }) => listAudit(ctx, query));
