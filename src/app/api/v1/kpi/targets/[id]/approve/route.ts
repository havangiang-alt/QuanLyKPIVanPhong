import { api } from "@/server/api";
import { zDecision } from "@/server/services/period";
import { decideTargets } from "@/server/services/policy";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zDecision }, ({ ctx, params, body }) => decideTargets(ctx, [params.id!], body.approve, body.reason));
