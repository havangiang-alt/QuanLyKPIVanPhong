import { api } from "@/server/api";
import { createAdjustment, listAdjustments, zAdjustment, zListQuery } from "@/server/services/disputes";

export const GET = api({ query: zListQuery }, ({ ctx, query }) => listAdjustments(ctx, query));
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zAdjustment, status: 201 }, ({ ctx, body }) => createAdjustment(ctx, body));
