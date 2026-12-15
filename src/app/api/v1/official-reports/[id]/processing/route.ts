import { api } from "@/server/api";
import { setDelivery, zDelivery } from "@/server/services/accounting";

export const POST = api({ roles: ["ACCOUNTANT"], body: zDelivery }, ({ ctx, params, body }) => setDelivery(ctx, params.id!, body));
