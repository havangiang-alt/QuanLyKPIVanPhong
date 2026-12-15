import { api } from "@/server/api";
import { generateFromTemplates, zGenerate } from "@/server/services/recurring";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zGenerate }, ({ ctx, body }) => generateFromTemplates(ctx, body));
