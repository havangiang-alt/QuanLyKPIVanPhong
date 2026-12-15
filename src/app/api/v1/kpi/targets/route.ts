import { z } from "zod";
import { vnMonth } from "@/domain/time";
import { api, zMonth } from "@/server/api";
import { listTargets } from "@/server/services/policy";

export const GET = api({ query: z.object({ month: zMonth.default(() => vnMonth()), departmentId: z.guid().optional() }) }, ({ ctx, query }) => listTargets(ctx, query.month, query.departmentId));
