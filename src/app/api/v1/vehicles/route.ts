import { api } from "@/server/api";
import { createVehicle, listVehicles, zVehicle } from "@/server/services/vehicles";

export const GET = api({}, ({ ctx }) => listVehicles(ctx));
export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zVehicle, status: 201 }, ({ ctx, body }) => createVehicle(ctx, body));
