import { api } from "@/server/api";
import { disableTemplate } from "@/server/services/tasks";

export const DELETE = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, ({ ctx, params }) => disableTemplate(ctx, params.id!));
