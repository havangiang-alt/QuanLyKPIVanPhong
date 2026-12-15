import { notFound } from "@/lib/errors";
import { api } from "@/server/api";
import { listUsers, updateUser, zUserPatch } from "@/server/services/org";

export const GET = api({ roles: ["SYSTEM_ADMIN"] }, async ({ params }) => {
  const u = (await listUsers()).find((x) => x.id === params.id);
  if (!u) throw notFound("Tài khoản");
  return u;
});
export const PATCH = api({ roles: ["SYSTEM_ADMIN"], body: zUserPatch }, ({ ctx, params, body }) => updateUser(ctx, params.id!, body));
/** Vô hiệu hóa, không xóa dữ liệu lịch sử. */
export const DELETE = api({ roles: ["SYSTEM_ADMIN"] }, ({ ctx, params }) => updateUser(ctx, params.id!, { isActive: false, reason: null }));
