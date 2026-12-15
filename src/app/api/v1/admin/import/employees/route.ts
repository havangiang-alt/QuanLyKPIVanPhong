import { api } from "@/server/api";
import { importEmployees, zImport } from "@/server/services/org";

export const POST = api({ roles: ["SYSTEM_ADMIN"], body: zImport }, ({ ctx, body }) => importEmployees(ctx, body));
