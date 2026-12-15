import { api } from "@/server/api";
import { addShiftLog, zShiftLog } from "@/server/services/shifts";

export const POST = api({ body: zShiftLog, status: 201 }, ({ ctx, params, body }) => addShiftLog(ctx, params.id!, body));
