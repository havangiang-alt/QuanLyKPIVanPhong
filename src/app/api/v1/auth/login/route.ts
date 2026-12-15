import { z } from "zod";
import { api, clientInfo } from "@/server/api";
import { login } from "@/server/services/auth";
import { sessionCookie } from "@/server/session";

export const POST = api(
  { public: true, body: z.object({ login: z.string().min(1, "Nhập tên đăng nhập").max(320), password: z.string().min(1, "Nhập mật khẩu").max(200) }) },
  async ({ req, body }) => {
    const r = await login(body, clientInfo(req));
    return Response.json({ ok: true, forcePasswordChange: r.forcePasswordChange }, { headers: { "Set-Cookie": sessionCookie(r.token), "Cache-Control": "no-store" } });
  },
);
