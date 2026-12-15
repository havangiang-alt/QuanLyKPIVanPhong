import { api } from "@/server/api";
import { blockVehicle, zBlock } from "@/server/services/vehicles";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zBlock }, ({ ctx, params, body }) => blockVehicle(ctx, params.id!, body));
