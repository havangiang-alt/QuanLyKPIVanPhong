import { z } from "zod";
import { vnMonth } from "@/domain/time";
import { api, zMonth } from "@/server/api";
import { myKpi } from "@/server/services/monthly";

export const GET = api({ query: z.object({ month: zMonth.default(() => vnMonth()) }) }, ({ ctx, query }) => myKpi(ctx, query.month));
