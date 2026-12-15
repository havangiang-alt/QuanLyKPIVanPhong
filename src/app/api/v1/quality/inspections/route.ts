import { api } from "@/server/api";
import { planInspection, zInspection } from "@/server/services/quality";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zInspection, status: 201 }, ({ ctx, body }) => planInspection(ctx, body));
