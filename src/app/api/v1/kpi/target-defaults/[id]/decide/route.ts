import { api } from "@/server/api";
import { zDecision } from "@/server/services/period";
import { decideTargetDefault } from "@/server/services/policy";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zDecision }, ({ ctx, params, body }) => decideTargetDefault(ctx, params.id!, body.approve, body.reason));
