import { api } from "@/server/api";
import { approveLock, zApproveLock } from "@/server/services/monthly";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zApproveLock }, ({ ctx, params, body }) => approveLock(ctx, params.id!, body));
