import { api } from "@/server/api";
import { setJobArchived, zReason } from "@/server/services/catalog";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zReason }, ({ ctx, params, body }) => setJobArchived(ctx, params.code!, false, body.reason));
