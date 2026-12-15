import { api } from "@/server/api";
import { setUserRoles, zRoles } from "@/server/services/org";

export const POST = api({ roles: ["SYSTEM_ADMIN"], body: zRoles }, ({ ctx, params, body }) => setUserRoles(ctx, params.id!, body));
