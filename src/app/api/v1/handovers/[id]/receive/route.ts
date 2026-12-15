import { api } from "@/server/api";
import { receive, zReceive } from "@/server/services/shifts";

export const POST = api({ body: zReceive }, ({ ctx, params, body }) => receive(ctx, params.id!, body));
