import { api } from "@/server/api";
import { createTargetDefault, listTargetDefaults, zTargetDefault } from "@/server/services/policy";

export const GET = api({ roles: ["COMPANY_LEADER", "OFFICE_HEAD"] }, async () => ({ items: await listTargetDefaults() }));
export const POST = api({ roles: ["COMPANY_LEADER", "OFFICE_HEAD"], body: zTargetDefault, status: 201 }, ({ ctx, body }) => createTargetDefault(ctx, body));
