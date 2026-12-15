import { api } from "@/server/api";
import { decideBooking, zBookingDecide } from "@/server/services/vehicles";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zBookingDecide }, ({ ctx, params, body }) => decideBooking(ctx, params.id!, body));
