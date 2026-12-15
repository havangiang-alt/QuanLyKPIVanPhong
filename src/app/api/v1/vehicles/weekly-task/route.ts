import { api } from "@/server/api";
import { createWeekTask, zWeekTask } from "@/server/services/vehicles";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zWeekTask, status: 201 }, ({ ctx, body }) => createWeekTask(ctx, body));
