import { api } from "@/server/api";
import { publishPlan } from "@/server/services/tasks";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, ({ ctx, params }) => publishPlan(ctx, params.id!));
