import { z } from "zod";
import { api } from "@/server/api";
import { changePassword } from "@/server/services/auth";

export const POST = api({ allowForced: true, body: z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(1).max(200) }) }, ({ ctx, body }) => changePassword(ctx, body));
