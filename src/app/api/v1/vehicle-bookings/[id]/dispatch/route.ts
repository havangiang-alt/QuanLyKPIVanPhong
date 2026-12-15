import { api } from "@/server/api";
import { dispatchTrip, zDispatch } from "@/server/services/vehicles";

export const POST = api({ body: zDispatch }, ({ ctx, params, body }) => dispatchTrip(ctx, params.id!, body));
