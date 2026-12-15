import { z } from "zod";
import { api, clientInfo } from "@/server/api";
import { requestReset } from "@/server/services/auth";

export const POST = api({ public: true, body: z.object({ login: z.string().min(1).max(320) }) }, async ({ req, body }) => {
  await requestReset(body.login, clientInfo(req).ip);
  return { message: "Nếu tài khoản tồn tại, quản trị hệ thống sẽ nhận được yêu cầu và liên hệ để cấp liên kết đặt lại mật khẩu." };
});
