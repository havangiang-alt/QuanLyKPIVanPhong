import { z } from "zod";
import { api, zMonth } from "@/server/api";
import { proposeFromDefaults } from "@/server/services/policy";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: z.object({ month: zMonth, departmentId: z.guid() }) }, ({ ctx, body }) => proposeFromDefaults(ctx, body.month, body.departmentId));
