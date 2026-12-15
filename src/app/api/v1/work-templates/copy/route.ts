import { api } from "@/server/api";
import { copyTemplates, zCopy } from "@/server/services/recurring";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zCopy }, ({ ctx, body }) => copyTemplates(ctx, body));
