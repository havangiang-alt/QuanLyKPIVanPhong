import { api } from "@/server/api";
import { createRevision, zRevision } from "@/server/services/monthly";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zRevision, status: 201 }, ({ ctx, params, body }) => createRevision(ctx, params.id!, body.reason));
