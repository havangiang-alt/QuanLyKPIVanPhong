import { api } from "@/server/api";
import { createPlan, listPlans, zPlanCreate, zPlanQuery } from "@/server/services/tasks";

export const GET = api({ query: zPlanQuery }, ({ ctx, query }) => listPlans(ctx, query));
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zPlanCreate, status: 201 }, ({ ctx, body }) => createPlan(ctx, body));
