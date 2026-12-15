import { z } from "zod";
import { api, clientInfo } from "@/server/api";
import { resetPassword } from "@/server/services/auth";

export const POST = api({ public: true, body: z.object({ token: z.string().min(20).max(200), newPassword: z.string().min(1).max(200) }) }, ({ req, body }) => resetPassword(body.token, body.newPassword, clientInfo(req).ip));
