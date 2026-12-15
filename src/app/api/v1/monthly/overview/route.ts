import { z } from "zod";
import { vnMonth } from "@/domain/time";
import { api, zMonth } from "@/server/api";
import { monthOverview } from "@/server/services/monthly";

export const GET = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: z.object({ month: zMonth.default(() => vnMonth()) }) }, async ({ ctx, query }) => ({
  month: query.month,
  items: (await monthOverview(ctx, query.month)).map(({ sheet: _, ...d }) => (d.isOfficial ? d : { ...d, totals: { ...d.totals, A: null, B: null, C: null } })),
}));
