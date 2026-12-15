import { api } from "@/server/api";
import { reopenTask, zReopen } from "@/server/services/execution";

export const POST = api({ roles: ["COMPANY_LEADER"], body: zReopen }, ({ ctx, params, body }) => reopenTask(ctx, params.id!, body));
