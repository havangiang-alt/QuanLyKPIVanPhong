import { api } from "@/server/api";
import { resolveShiftLog, zResolve } from "@/server/services/shifts";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zResolve }, ({ ctx, params, body }) => resolveShiftLog(ctx, params.id!, body));
