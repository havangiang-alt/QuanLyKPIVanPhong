import { api } from "@/server/api";
import { addService, zServiceIn } from "@/server/services/vehicles";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zServiceIn, status: 201 }, ({ ctx, params, body }) => addService(ctx, params.id!, body));
