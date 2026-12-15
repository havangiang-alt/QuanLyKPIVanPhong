import { api } from "@/server/api";
import { readNotifications, zRead } from "@/server/services/overview";

export const POST = api({ body: zRead }, ({ ctx, body }) => readNotifications(ctx, body.ids));
