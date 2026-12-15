import { api } from "@/server/api";
import { zReason } from "@/server/services/catalog";
import { cancelInspection } from "@/server/services/quality";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zReason }, ({ ctx, params, body }) => cancelInspection(ctx, params.id!, body.reason));
