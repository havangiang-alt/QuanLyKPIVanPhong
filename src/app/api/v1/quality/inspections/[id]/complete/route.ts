import { api } from "@/server/api";
import { completeInspection, zInspectionDone } from "@/server/services/quality";

export const POST = api({ body: zInspectionDone }, ({ ctx, params, body }) => completeInspection(ctx, params.id!, body));
