import { api } from "@/server/api";
import { decideAppeal, zAppealDecide } from "@/server/services/disputes";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zAppealDecide }, ({ ctx, params, body }) => decideAppeal(ctx, params.id!, body));
