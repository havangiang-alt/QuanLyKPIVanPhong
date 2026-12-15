import { api } from "@/server/api";
import { logout } from "@/server/services/auth";
import { sessionCookie } from "@/server/session";

export const POST = api({ allowForced: true }, async ({ ctx }) => {
  await logout(ctx);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie("") } });
});
