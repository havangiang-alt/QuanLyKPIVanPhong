import { api } from "@/server/api";
import { changeShift, zShiftChange } from "@/server/services/shifts";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zShiftChange }, ({ ctx, params, body }) => changeShift(ctx, params.id!, body));
