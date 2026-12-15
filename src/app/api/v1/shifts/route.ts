import { api } from "@/server/api";
import { createShifts, listShifts, zShift, zShiftQuery } from "@/server/services/shifts";

export const GET = api({ query: zShiftQuery }, ({ ctx, query }) => listShifts(ctx, query));
export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zShift, status: 201 }, ({ ctx, body }) => createShifts(ctx, body));
