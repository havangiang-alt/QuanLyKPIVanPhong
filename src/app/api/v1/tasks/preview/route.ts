import { z } from "zod";
import { api } from "@/server/api";
import { previewTask, zTask } from "@/server/services/tasks";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zTask, query: z.object({ selfId: z.guid().optional() }) }, ({ ctx, body, query }) => previewTask(ctx, body, query.selfId));
