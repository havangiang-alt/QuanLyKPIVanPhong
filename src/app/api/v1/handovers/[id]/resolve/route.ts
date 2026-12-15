import { api } from "@/server/api";
import { resolveHandover, zResolve } from "@/server/services/shifts";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zResolve }, ({ ctx, params, body }) => resolveHandover(ctx, params.id!, body));
