import { api } from "@/server/api";
import { rejectJob, zReason } from "@/server/services/catalog";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zReason }, ({ ctx, params, body }) => rejectJob(ctx, params.code!, body.reason));
