import { z } from "zod";
import { api, zText } from "@/server/api";
import { returnReport } from "@/server/services/monthly";

export const POST = api({ roles: ["COMPANY_LEADER"], body: z.object({ reason: zText(5, 2000) }) }, ({ ctx, params, body }) => returnReport(ctx, params.id!, body.reason));
