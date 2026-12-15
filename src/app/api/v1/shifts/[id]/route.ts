import { api } from "@/server/api";
import { getShift } from "@/server/services/shifts";

export const GET = api({}, ({ ctx, params }) => getShift(ctx, params.id!));
