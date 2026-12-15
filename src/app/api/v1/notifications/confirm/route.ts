import { api } from "@/server/api";
import { confirmNotification, zConfirm } from "@/server/services/overview";

export const POST = api({ body: zConfirm }, ({ ctx, body }) => confirmNotification(ctx, body.id));
