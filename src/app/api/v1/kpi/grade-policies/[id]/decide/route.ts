import { api } from "@/server/api";
import { zDecision } from "@/server/services/period";
import { decideGradePolicy } from "@/server/services/policy";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zDecision }, ({ ctx, params, body }) => decideGradePolicy(ctx, params.id!, body.approve, body.reason));
