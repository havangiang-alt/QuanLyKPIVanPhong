import { api } from "@/server/api";
import { createException, listExceptions, zException, zListQuery } from "@/server/services/disputes";

export const GET = api({ query: zListQuery }, ({ ctx, query }) => listExceptions(ctx, query));
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zException, status: 201 }, ({ ctx, body }) => createException(ctx, body));
