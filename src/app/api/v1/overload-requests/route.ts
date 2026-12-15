import { api } from "@/server/api";
import { reportOverload, zOverload } from "@/server/services/coordination";

export const POST = api({ body: zOverload, status: 201 }, ({ ctx, body }) => reportOverload(ctx, body));
