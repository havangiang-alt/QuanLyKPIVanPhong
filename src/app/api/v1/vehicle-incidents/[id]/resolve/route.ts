import { api } from "@/server/api";
import { zResolve } from "@/server/services/shifts";
import { resolveIncident } from "@/server/services/vehicles";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zResolve }, ({ ctx, params, body }) => resolveIncident(ctx, params.id!, body.resolution));
