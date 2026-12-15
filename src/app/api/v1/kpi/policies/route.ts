import { api } from "@/server/api";
import { createPolicy, listPolicies, zPolicy } from "@/server/services/policy";

export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, async () => ({ items: await listPolicies() }));
export const POST = api({ roles: ["COMPANY_LEADER", "OFFICE_HEAD"], body: zPolicy, status: 201 }, ({ ctx, body }) => createPolicy(ctx, body));
