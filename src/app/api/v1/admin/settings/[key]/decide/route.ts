import { api } from "@/server/api";
import { decideSetting, zDecision } from "@/server/services/period";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zDecision }, ({ ctx, params, body }) => decideSetting(ctx, params.key!, body));
