import { api } from "@/server/api";
import { decidePolicy, zPolicyDecide } from "@/server/services/policy";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zPolicyDecide }, ({ ctx, params, body }) => decidePolicy(ctx, params.id!, body));
