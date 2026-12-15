import { api } from "@/server/api";
import { submitJob, zJobSubmit } from "@/server/services/catalog";

export const POST = api({ roles: ["SYSTEM_ADMIN", "COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zJobSubmit }, ({ ctx, params, body }) => submitJob(ctx, params.code!, body));
