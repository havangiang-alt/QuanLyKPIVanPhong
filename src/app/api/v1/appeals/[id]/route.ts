import { api } from "@/server/api";
import { actOnAppeal, getAppeal, zAppealAction } from "@/server/services/disputes";

export const GET = api({}, ({ ctx, params }) => getAppeal(ctx, params.id!));
export const PATCH = api({ body: zAppealAction }, ({ ctx, params, body }) => actOnAppeal(ctx, params.id!, body));
