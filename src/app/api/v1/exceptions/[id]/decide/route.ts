import { api } from "@/server/api";
import { decideException, zExceptionDecide } from "@/server/services/disputes";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zExceptionDecide }, ({ ctx, params, body }) => decideException(ctx, params.id!, body));
