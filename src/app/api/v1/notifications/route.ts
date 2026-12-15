import { api } from "@/server/api";
import { listNotifications } from "@/server/services/overview";

export const GET = api({}, ({ ctx }) => listNotifications(ctx));
