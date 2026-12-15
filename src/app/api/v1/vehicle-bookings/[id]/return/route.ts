import { api } from "@/server/api";
import { returnTrip, zReturn } from "@/server/services/vehicles";

export const POST = api({ body: zReturn }, ({ ctx, params, body }) => returnTrip(ctx, params.id!, body));
