import { api } from "@/server/api";
import { resetUser } from "@/server/services/org";

export const POST = api({ roles: ["SYSTEM_ADMIN"] }, ({ ctx, params }) => resetUser(ctx, params.id!));
