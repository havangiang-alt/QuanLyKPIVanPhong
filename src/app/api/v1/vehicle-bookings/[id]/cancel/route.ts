import { api } from "@/server/api";
import { zReason } from "@/server/services/catalog";
import { cancelBooking } from "@/server/services/vehicles";

export const POST = api({ body: zReason }, ({ ctx, params, body }) => cancelBooking(ctx, params.id!, body.reason));
