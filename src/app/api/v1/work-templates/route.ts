import { z } from "zod";
import { api, zMonth } from "@/server/api";
import { createTemplate, recurringBoard, zTemplate } from "@/server/services/recurring";

export const GET = api({ query: z.object({ departmentId: z.guid().optional(), month: zMonth.optional() }) }, ({ ctx, query }) => recurringBoard(ctx, query.departmentId, query.month));
export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zTemplate, status: 201 }, ({ ctx, body }) => createTemplate(ctx, body));
