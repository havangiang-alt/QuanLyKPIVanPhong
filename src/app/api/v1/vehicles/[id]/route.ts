import { api } from "@/server/api";
import { getVehicle, updateVehicle, zVehiclePatch } from "@/server/services/vehicles";

export const GET = api({}, ({ ctx, params }) => getVehicle(ctx, params.id!));
export const PATCH = api({ roles: ["DEPARTMENT_MANAGER"], body: zVehiclePatch }, ({ ctx, params, body }) => updateVehicle(ctx, params.id!, body));
