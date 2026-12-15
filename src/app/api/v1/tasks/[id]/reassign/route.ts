import { api } from "@/server/api";
import { reassign, zReassign } from "@/server/services/coordination";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zReassign }, ({ ctx, params, body }) => reassign(ctx, params.id!, body));
