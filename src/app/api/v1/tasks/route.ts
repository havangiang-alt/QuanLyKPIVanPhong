import { api } from "@/server/api";
import { createTask, listTasks, zTask, zTaskQuery } from "@/server/services/tasks";

export const GET = api({ query: zTaskQuery }, ({ ctx, query }) => listTasks(ctx, query));
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zTask, status: 201 }, ({ ctx, body }) => createTask(ctx, body));
