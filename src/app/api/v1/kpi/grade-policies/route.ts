import { api } from "@/server/api";
import { createGradePolicy, listGradePolicies, zGradePolicy } from "@/server/services/policy";

export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"] }, async () => ({ items: await listGradePolicies() }));
export const POST = api({ roles: ["COMPANY_LEADER", "OFFICE_HEAD"], body: zGradePolicy, status: 201 }, ({ ctx, body }) => createGradePolicy(ctx, body));
