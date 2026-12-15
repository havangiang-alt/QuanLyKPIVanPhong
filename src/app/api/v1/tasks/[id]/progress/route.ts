import { api } from "@/server/api";
import { managerProgress, zManagerProgress } from "@/server/services/execution";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zManagerProgress }, ({ ctx, params, body }) => managerProgress(ctx, params.id!, body));
