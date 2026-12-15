import { api } from "@/server/api";
import { changePriority, zPriority } from "@/server/services/coordination";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zPriority }, ({ ctx, params, body }) => changePriority(ctx, params.id!, body));
