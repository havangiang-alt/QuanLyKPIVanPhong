import { z } from "zod";
import { api } from "@/server/api";
import { createTemplate, listTemplates, zTemplate } from "@/server/services/tasks";

export const GET = api({ query: z.object({ departmentId: z.guid().optional() }) }, async ({ ctx, query }) => ({ items: await listTemplates(ctx, query.departmentId) }));
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zTemplate, status: 201 }, ({ ctx, body }) => createTemplate(ctx, body));
