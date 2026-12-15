import { api } from "@/server/api";
import { createEmployee, listEmployees, zEmployee, zEmployeeQuery } from "@/server/services/org";

export const GET = api({ query: zEmployeeQuery }, ({ ctx, query }) => listEmployees(ctx, query));
export const POST = api({ roles: ["SYSTEM_ADMIN"], body: zEmployee, status: 201 }, ({ ctx, body }) => createEmployee(ctx, body));
