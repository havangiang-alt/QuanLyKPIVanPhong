import { api } from "@/server/api";
import { updateDepartment, zDepartmentPatch } from "@/server/services/org";

export const PATCH = api({ roles: ["SYSTEM_ADMIN"], body: zDepartmentPatch }, ({ ctx, params, body }) => updateDepartment(ctx, params.id!, body));
