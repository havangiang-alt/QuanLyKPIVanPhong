import { api } from "@/server/api";
import { decideAdjustment, zAdjustmentDecide } from "@/server/services/disputes";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zAdjustmentDecide }, ({ ctx, params, body }) => decideAdjustment(ctx, params.id!, body));
