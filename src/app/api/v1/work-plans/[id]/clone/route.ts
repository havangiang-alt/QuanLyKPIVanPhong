import { api } from "@/server/api";
import { clonePlan, zClone } from "@/server/services/tasks";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zClone, status: 201 }, ({ ctx, params, body }) => clonePlan(ctx, params.id!, body.weekStart));
