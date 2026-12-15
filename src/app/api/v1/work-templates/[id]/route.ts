import { api } from "@/server/api";
import { disableTemplate, updateTemplate, zTemplatePatch } from "@/server/services/recurring";

export const PATCH = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zTemplatePatch }, ({ ctx, params, body }) => updateTemplate(ctx, params.id!, body));
export const DELETE = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, ({ ctx, params }) => disableTemplate(ctx, params.id!));
