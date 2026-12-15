import { api } from "@/server/api";
import { decideOverload, zOverloadDecide } from "@/server/services/coordination";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zOverloadDecide }, ({ ctx, params, body }) => decideOverload(ctx, params.id!, body));
