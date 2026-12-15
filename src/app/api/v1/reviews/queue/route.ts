import { z } from "zod";
import { api } from "@/server/api";
import { reviewQueue } from "@/server/services/execution";

export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: z.object({ departmentId: z.guid().optional() }) }, ({ ctx, query }) => reviewQueue(ctx, query.departmentId));
