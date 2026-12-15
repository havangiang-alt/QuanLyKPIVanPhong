import { api } from "@/server/api";
import { createFinding, zFinding } from "@/server/services/quality";

export const POST = api({ roles: ["DEPARTMENT_MANAGER"], body: zFinding, status: 201 }, ({ ctx, body }) => createFinding(ctx, body));
