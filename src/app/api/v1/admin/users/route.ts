import { api } from "@/server/api";
import { createUser, listUsers, zUser } from "@/server/services/org";

export const GET = api({ roles: ["SYSTEM_ADMIN"] }, async () => ({ items: await listUsers() }));
export const POST = api({ roles: ["SYSTEM_ADMIN"], body: zUser, status: 201 }, ({ ctx, body }) => createUser(ctx, body));
