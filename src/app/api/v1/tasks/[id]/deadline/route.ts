import { api } from "@/server/api";
import { changeDeadline, zDeadline } from "@/server/services/execution";

export const POST = api({ roles: ["COMPANY_LEADER", "DEPARTMENT_MANAGER"], body: zDeadline }, ({ ctx, params, body }) => changeDeadline(ctx, params.id!, body));
