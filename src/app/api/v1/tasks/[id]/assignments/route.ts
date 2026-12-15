import { api } from "@/server/api";
import { setAssignees, zAssignees } from "@/server/services/tasks";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zAssignees }, ({ ctx, params, body }) => setAssignees(ctx, params.id!, body.assignees));
