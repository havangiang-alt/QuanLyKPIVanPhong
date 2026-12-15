import { api } from "@/server/api";
import { handOver, zHandover } from "@/server/services/shifts";

export const POST = api({ body: zHandover, status: 201 }, ({ ctx, params, body }) => handOver(ctx, params.id!, body));
