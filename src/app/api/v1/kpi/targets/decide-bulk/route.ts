import { z } from "zod";
import { api } from "@/server/api";
import { zDecision } from "@/server/services/period";
import { decideTargets } from "@/server/services/policy";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zDecision.extend({ ids: z.array(z.guid()).min(1).max(200) }) }, ({ ctx, body }) => decideTargets(ctx, body.ids, body.approve, body.reason));
